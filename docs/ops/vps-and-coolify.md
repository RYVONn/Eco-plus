# VPS and Coolify for staging (MOA-199)

Goal: one small server that runs Coolify, and on it the staging API and its PostgreSQL database. Production gets its own server later; do not share them.

Prices below were read from public pages and reseller comparison sites on 28 Nov 2026. They disagree with each other (Hetzner raised prices twice in 2026) and a provider's own order page is the only source that counts. **Check the price on the order page on the day you buy.** Nothing below was measured by us.

## Which server size

Coolify itself needs at least 2 CPU cores, 2 GB RAM and 10 to 30 GB of free disk (its docs and install page give different disk numbers; plan for 30 GB). It uses roughly 600 MB of RAM for itself. The API, PostgreSQL and a Docker build on the same machine will not fit in 2 GB.

Start with **2 vCPU, 4 GB RAM, 40 GB disk or more**. Docker builds are the heaviest moment; if builds fail with "killed", add a 2 GB swap file or build the image elsewhere. Move up when `docs/ops/monitoring.md` alerts fire on RAM or disk.

## Three providers compared

| | Hetzner Cloud (CX23 or similar) | DigitalOcean (Basic droplet) | Contabo (Cloud VPS 10) |
|---|---|---|---|
| Plan | 2 vCPU, 4 GB RAM, 40 GB | 2 vCPU, 4 GB RAM, 80 GB | 4 vCPU, 8 GB RAM, 75 GB NVMe |
| Price per month | about EUR 3 to 6 depending on the date and source; **to verify** | about USD 24; **to verify** | about EUR 4.50 to 5.50; **to verify** |
| Datacenters near Egypt | Germany (Falkenstein, Nuremberg) and Finland (Helsinki). No Middle East location | Frankfurt, Amsterdam, London and others. No Middle East location | Germany, UK and others. **To verify** the full list when ordering |
| Latency from Egypt | **Not measured.** Expect a European round trip; test first | **Not measured** | **Not measured** |
| Billing | Hourly with a monthly cap, no minimum term | Per second with a monthly cap | Monthly, longer terms are cheaper; **to verify** the terms |
| Reputation notes | Best price for performance in most comparisons. Some plans were sold out or re-priced in 2026 | Costs about 3 to 5 times more for the same size, but has good docs and a Coolify one-click image | Very cheap for the size. Review sites rate its support and disk speed lower; fine for staging, think twice for production |

Recommendation for staging: **Hetzner in Germany or Finland**, because it is the cheapest of the reliable options and bills hourly, so a mistake costs cents. Use DigitalOcean if you want a one-click Coolify image and accept the price. Use Contabo only if budget is the single deciding factor.

### Measure latency before you pay

Do this from the network the team and the first users will use (home and mobile data), not from a cloud shell.

1. Ask each provider's looking-glass or speed-test page for a test IP, or use the public test hostnames they list in their docs.
2. Run `ping -c 20 <test-ip>` and `mtr -rw -c 50 <test-ip>` (Windows: `ping` and `tracert`).
3. Write median and worst values in a table in the Linear issue. Anything under about 150 ms round trip is fine for this API; the app is not real-time.
4. Pick the lowest, then re-check after the server exists.

## Order the server

1. Region: the one with the best measured latency. Image: Ubuntu 24.04 LTS.
2. Add your **SSH public key** at order time. Do not use a root password.
3. Turn on the provider's paid snapshot or backup feature if it is cheap; it does not replace database backups (see `staging.md`).
4. Note the public IPv4 address.

## Harden it before installing anything

Log in once as root with the key, then:

- [ ] Create a normal user with sudo: `adduser deploy`, `usermod -aG sudo deploy`, copy `~/.ssh/authorized_keys` to it.
- [ ] Turn password login off. In `/etc/ssh/sshd_config.d/99-hardening.conf` set `PasswordAuthentication no`, `PermitRootLogin prohibit-password`, `PubkeyAuthentication yes`; then `sudo systemctl reload ssh`. Open a second terminal and confirm you can still log in before closing the first.
- [ ] Firewall: allow only 22, 80 and 443 inbound. With ufw: `sudo ufw default deny incoming`, `sudo ufw allow 22/tcp`, `sudo ufw allow 80/tcp`, `sudo ufw allow 443/tcp`, `sudo ufw enable`. Also set the same rule in the provider's cloud firewall so a mistake in one place is covered by the other.
- [ ] Coolify uses port 8000 for its dashboard and 6001 and 6002 for its websocket and terminal. Open 8000 only for the first login if you need to, then close it and reach the dashboard through a domain over HTTPS (below). Never leave 5432 (PostgreSQL) open.
- [ ] Automatic security updates: `sudo apt install unattended-upgrades` and `sudo dpkg-reconfigure -plow unattended-upgrades`.
- [ ] Optional but cheap: `sudo apt install fail2ban`.
- [ ] Keep the server timezone on UTC. The app decides what "today" means with `APP_TIMEZONE`.

Docker publishes container ports by editing iptables itself, which **bypasses ufw**. Therefore never map a database port to the host in Coolify (leave "Make it publicly available" off for PostgreSQL), and rely on the provider's cloud firewall as the second layer.

## Install Coolify

Use the official installer, as root on a fresh server (source: Coolify's own install page, check it for changes):

```
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | sudo bash
```

When it finishes it prints the dashboard address (`http://<server-ip>:8000`).

1. Open it and **create the admin account immediately**: anyone who reaches the page first becomes the owner.
2. Use a strong unique password and a password manager.
3. Turn on two-factor sign-in for that account in Coolify's profile settings.
4. Back up `/data/coolify/source/.env` to a safe place off the server. It holds the generated secrets; without it you cannot restore Coolify.

## DNS and HTTPS

Names used in these docs: `api-staging.<your-domain>` for the API and `app-staging.<your-domain>` for the Flutter web builds (later) and `coolify.<your-domain>` for the dashboard.

1. At your DNS provider add **A records** for the three names pointing to the server IPv4. Add AAAA records only if you also use IPv6 on the server.
2. In Coolify: Settings, set the instance domain to `https://coolify.<your-domain>`. Coolify's proxy (Traefik) asks Let's Encrypt for the certificate; this works once DNS has propagated and ports 80 and 443 are open.
3. When you add the API application, give it the domain `https://api-staging.<your-domain>`; the certificate is issued the same way.
4. Check: `curl -I https://api-staging.<your-domain>/health` answers `200` over HTTPS. Then close port 8000 on the firewall.
5. Set `TRUST_PROXY=1` on the API (Coolify's proxy is one hop). Rate limits depend on it to see real client addresses.

Next: `docs/ops/staging.md` for deploying the API, and `docs/ops/monitoring.md` for alerts.
