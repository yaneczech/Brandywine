import { error } from '@sveltejs/kit';
import { getArticle } from '$lib/help/articles';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const article = getArticle(params.slug);
	if (!article) error(404, 'Help article not found');
	return { id: article.id };
};
