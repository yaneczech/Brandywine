import type { PageServerLoad } from './$types';
import { db } from '$db';
import { assets, assetJobs, folders, type AssetJobStatus } from '$db/schema';
import { desc, count, eq, asc, inArray, min, sql } from 'drizzle-orm';

export type AssetJobView = {
	kind: string;
	status: AssetJobStatus;
	attempts: number;
	error: string | null;
	updatedAt: Date;
};

export type MediaQueueSummary = {
	pending: number;
	processing: number;
	failed: number;
	/** Oldest waiting or running output; long waits suggest a stopped worker */
	oldestOpenAt: Date | null;
};

/** Pure: folds the per-status rows of the summary query. Exported for tests. */
function summarizeMediaJobs(
	rows: { status: string; total: number; oldest: Date | string | null }[],
): MediaQueueSummary {
	const summary: MediaQueueSummary = { pending: 0, processing: 0, failed: 0, oldestOpenAt: null };
	for (const r of rows) {
		if (r.status === 'pending' || r.status === 'processing' || r.status === 'failed') summary[r.status] = Number(r.total);
		if ((r.status === 'pending' || r.status === 'processing') && r.oldest) {
			const at = new Date(r.oldest);
			if (!summary.oldestOpenAt || at < summary.oldestOpenAt) summary.oldestOpenAt = at;
		}
	}
	return summary;
}

export type FolderWithCount = {
	id: string;
	parentId: string | null;
	name: string;
	path: string;
	description: string | null;
	color: string | null;
	icon: string | null;
	sortOrder: number;
	assetCount: number;
	children?: FolderWithCount[];
};

function buildTree(rows: FolderWithCount[]): FolderWithCount[] {
	const map = new Map(rows.map(r => [r.id, { ...r, children: [] as FolderWithCount[] }]));
	const roots: FolderWithCount[] = [];
	for (const node of map.values()) {
		if (node.parentId && map.has(node.parentId)) {
			map.get(node.parentId)!.children!.push(node);
		} else {
			roots.push(node);
		}
	}
	return roots;
}

// Collect all unique tags with counts from all assets
function collectTags(assetRows: { tags: string[] | null }[]): { tag: string; count: number }[] {
	const map = new Map<string, number>();
	for (const a of assetRows) {
		for (const t of a.tags ?? []) {
			map.set(t, (map.get(t) ?? 0) + 1);
		}
	}
	return [...map.entries()]
		.map(([tag, count]) => ({ tag, count }))
		.sort((a, b) => b.count - a.count);
}

export const load: PageServerLoad = async () => {
	const [assetRows, folderRows, [{ total }]] = await Promise.all([
		db.select({
			id:             assets.id,
			filename:       assets.filename,
			mime:           assets.mime,
			size:           assets.size,
			storagePath:    assets.storagePath,
			thumbnailPath:  assets.thumbnailPath,
			convertedPaths: assets.convertedPaths,
			folderId:       assets.folderId,
			tags:           assets.tags,
			metadata:       assets.metadata,
			hash:           assets.hash,
			createdAt:      assets.createdAt,
			updatedAt:      assets.updatedAt,
		}).from(assets).orderBy(desc(assets.createdAt)).limit(200),
		db.select({
			id:          folders.id,
			parentId:    folders.parentId,
			name:        folders.name,
			path:        folders.path,
			description: folders.description,
			color:       folders.color,
			icon:        folders.icon,
			sortOrder:   folders.sortOrder,
			assetCount:  count(assets.id),
		})
		.from(folders)
		.leftJoin(assets, eq(assets.folderId, folders.id))
		.groupBy(folders.id)
		.orderBy(asc(folders.sortOrder), asc(folders.path)),
		db.select({ total: count() }).from(assets),
	]);

	const ids = assetRows.map((a) => a.id);
	const [jobRows, summaryRows] = await Promise.all([
		ids.length
			? db.select({
				assetId:   assetJobs.assetId,
				kind:      assetJobs.kind,
				status:    assetJobs.status,
				attempts:  assetJobs.attempts,
				error:     assetJobs.error,
				updatedAt: assetJobs.updatedAt,
			}).from(assetJobs).where(inArray(assetJobs.assetId, ids))
			: Promise.resolve([]),
		db.select({
			status: assetJobs.status,
			total:  count(),
			// updatedAt: last (re)request or start, so a retry restarts the clock
			oldest: min(assetJobs.updatedAt),
		}).from(assetJobs)
			.where(sql`${assetJobs.status} <> 'ready'`)
			.groupBy(assetJobs.status),
	]);

	const jobsByAsset = new Map<string, AssetJobView[]>();
	for (const { assetId, ...job } of jobRows) {
		const list = jobsByAsset.get(assetId) ?? [];
		list.push(job);
		jobsByAsset.set(assetId, list);
	}

	return {
		assets: assetRows.map((a) => ({ ...a, jobs: jobsByAsset.get(a.id) ?? [] })),
		mediaQueue: summarizeMediaJobs(summaryRows),
		folderTree: buildTree(folderRows as FolderWithCount[]),
		folderList: folderRows as FolderWithCount[],
		tags: collectTags(assetRows as { tags: string[] | null }[]),
		total,
	};
};
