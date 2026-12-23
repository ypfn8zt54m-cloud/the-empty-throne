import os from 'node:os';

// Windows can call a host-only VM adapter "Ethernet 3". Prefer Wi-Fi even
// when a virtual adapter is listed first and uses a different private range.
export function lanAddress(interfaces = os.networkInterfaces(), override = process.env.LAN_IP) {
  const candidates = [];
  for (const [name, list] of Object.entries(interfaces)) {
    for (const { address, family, internal } of list ?? []) {
      if (family !== 'IPv4' || internal || address.startsWith('169.254.')) continue;
      const virtual = /vethernet|virtual|vmware|wsl|vpn|tailscale|docker|hamachi|vbox|host.only|tun\d/i.test(name);
      const wifi = /wi[ -]?fi|wlan|wireless/i.test(name);
      const privateIP = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);
      const rank = (virtual ? 10 : 0) + (wifi ? 0 : 2) + (privateIP ? 0 : 1);
      candidates.push({ address, rank });
    }
  }
  if (override && candidates.some(a => a.address === override)) return override;
  return candidates.sort((a, b) => a.rank - b.rank)[0]?.address ?? 'localhost';
}
