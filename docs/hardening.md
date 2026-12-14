# Running Brandywine safely on a public address

This guide is for a Brandywine that people outside your organisation reach
over the internet, such as suppliers and agencies, while the server itself
stands in your office: typically a [Raspberry Pi](INSTALL.md#raspberry-pi-and-other-small-servers)
reached through the office router with port forwarding.

The aim is simple: **if someone ever broke into the Brandywine server, they
must find nothing there and be able to go nowhere from it.** Most of that is
done by the network, not by Brandywine.

Work through the sections in order. The checklist at the end sums them up.

## 1. Keep the server out of the office network

This step matters most. A server that is reachable from the internet should
never sit in the same network as office computers, file shares and printers.

- **Put it in its own network**: a separate VLAN or the router's "DMZ"
  network/zone (business routers such as MikroTik, Ubiquiti, pfSense/OPNsense,
  TP-Link Omada or Fortinet all have one). A separate cheap router or a guest
  network that isolates its clients is a fallback for small offices.
- **Block everything from that network into the office network.** The rule
  in the router is "DMZ → LAN: drop". The Pi may go out to the internet (for
  updates, e-mail and certificates) and nothing else.
- **Allow the office network to reach the Pi** only for what you need: the
  web pages and SSH for the administrator's computer. Replies to those
  connections are allowed automatically.
- **Forward only ports 80 and 443** from the internet to the Pi. Nothing else:
  not SSH, not the database.

> **Not the "DMZ host" setting.** Many home routers call it "DMZ" when they
> forward *every* port to one device. That is the opposite of what you want.
> Use normal port forwarding for 80 and 443.

Ask whoever manages your router or IT to set this up if you do not; it is a
routine request ("put this device in an isolated DMZ VLAN, forward 80 and 443
to it, block DMZ to LAN").

## 2. Secure the Raspberry Pi

- **Install a 64-bit Raspberry Pi OS Lite** (no desktop) and create your own
  user with a strong password. Do not keep a default user name and password.
- **SSH with keys only.** Copy your key with `ssh-copy-id`, then in
  `/etc/ssh/sshd_config` set:

  ```
  PasswordAuthentication no
  PermitRootLogin no
  ```

  and run `sudo systemctl restart ssh`. Because SSH is not forwarded from the
  internet (section 1), only the office network can reach it.
- **Security updates install themselves:**

  ```bash
  sudo apt install unattended-upgrades
  sudo dpkg-reconfigure -plow unattended-upgrades
  ```

- **A firewall on the Pi** as a second layer, allowing SSH only from the office
  network (replace the address range with yours):

  ```bash
  sudo apt install ufw
  sudo ufw default deny incoming
  sudo ufw allow from 192.168.1.0/24 to any port 22 proto tcp
  sudo ufw allow 80,443/tcp
  sudo ufw enable
  ```

  Note that Docker manages its own firewall rules and ports published by
  containers are open even when ufw would block them. Brandywine publishes
  only 80 and 443 (the `proxy` service); the database and Redis are not
  published, so they are reachable only from Brandywine's own containers.
  Never start it with `compose.dev.yml` on this server: that file publishes
  the database and Redis.
- **fail2ban** is not needed for SSH when SSH is reachable only from the office
  and accepts only keys. Add it if you ever have to open SSH to the internet.
- **Nothing else on the Pi.** Do not install other services, store files or
  keep passwords for other company systems on it.

## 3. Configure Brandywine

- **Strong, unique passwords for every admin account**, kept in a password
  manager. Create accounts only for people who edit the manual; suppliers
  read it without an account.
- **Keep the admin inside the office (recommended).** Brandywine does not yet
  limit repeated sign-in attempts, so the sign-in page should not be open to
  the whole internet. The reverse proxy can allow the admin and sign-in only
  from your office's public IP address and network, while the manual stays
  public. Copy the Caddyfile and add a rule:

  ```bash
  cp Caddyfile Caddyfile.custom
  ```

  In `Caddyfile.custom`, right below the line `{$APP_DOMAIN:localhost} {`
  (the one without `http://`), add:

  ```
  @outside_admin {
  	path /admin /admin/* /api/auth/*
  	not remote_ip 203.0.113.10 192.168.1.0/24
  }
  respond @outside_admin 403
  ```

  where `203.0.113.10` is your office's public IP address and
  `192.168.1.0/24` your office network. Then set `CADDYFILE=./Caddyfile.custom`
  in `.env` and run `./brandywine start`. Run `./brandywine install
  --reconfigure` later and it sets `CADDYFILE` back, so check it afterwards.
  Admins working from home then connect through the office VPN. If someone
  in the office gets "403", the router passes their visits on from another
  address (often its own); add that address to the list.
- **Decide who may read the manual** in Admin → Settings → Access. "Everyone
  with a shared password" keeps the manual away from search engines and
  casual visitors; share the password with suppliers and change it when a
  supplier relationship ends.
- **Turn off plugin uploads** once you have the plugins you need. A plugin is
  code that runs on the server, so an admin account that is taken over could
  otherwise install anything. In `.env`:

  ```bash
  PLUGIN_INSTALLS=disabled
  ```

  then `./brandywine start`. Installed plugins keep working.
- **Set up e-mail (SMTP)** so password resets and sign-in links go to people's
  inboxes rather than to the server log.
- **Leave the secrets in `.env` alone and private.** The installer generated
  them; the file is readable only by its owner. Do not copy it anywhere
  unencrypted.

## 4. Keep it up to date

- **`./brandywine update`** once a month and whenever a security release is
  announced. Watch the repository's releases (GitHub → Watch → Custom →
  Releases) to be told. The update makes a backup first.
- **Docker** is updated by the system updates if it was installed from
  Docker's package repository (the installer does that).
- `./brandywine doctor` checks that everything is in order after a change.

## 5. Backups away from the server

- `./brandywine backup` writes the database, uploads and plugins to
  `backups/`. Run it daily with cron:

  ```bash
  crontab -e
  # every night at 2:30
  30 2 * * * cd /home/you/brandywine && ./brandywine backup >/dev/null 2>&1
  ```

- **Copy the backups off the Pi**, for example with `rsync` to a NAS or to
  cloud storage. Let the NAS fetch the backups from the Pi rather than the Pi
  writing to the NAS: that way the Pi needs no access into the office network
  and no password for the NAS.
- Delete old backups now and then, and try a restore once
  (`./brandywine restore backups/<date>`) so you know it works.

## Checklist

- [ ] The Pi is in an isolated DMZ/VLAN; traffic from it to the office network is blocked
- [ ] Only ports 80 and 443 are forwarded to it; no "DMZ host" setting
- [ ] Own user, SSH with keys only, no root login
- [ ] Automatic security updates on
- [ ] ufw allows SSH only from the office network
- [ ] Strong unique admin passwords; accounts only for editors
- [ ] Admin and sign-in allowed only from the office (`Caddyfile.custom`)
- [ ] Manual access mode chosen (shared password for suppliers)
- [ ] `PLUGIN_INSTALLS=disabled`
- [ ] SMTP set up
- [ ] Monthly `./brandywine update`; release notifications on
- [ ] Nightly backup, copied off the Pi; a restore tried once

## Alternative: a tunnel instead of open ports

Cloudflare Tunnel and similar services let the Pi connect out to the provider,
so no port is forwarded and your office IP address stays hidden. It does not
replace section 1: the Pi still belongs in its own network. Brandywine's
installer does not set tunnels up yet, and Cloudflare's free plan limits
uploads to 100 MB per file.
