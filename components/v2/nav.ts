import { GO_LIVE_ENABLED, SANDBOX_ENABLED } from '@/lib/features';
import type { ComponentType, SVGProps } from 'react';
import { BookOpen, FlaskConical, House, KeyRound, Rocket, ScrollText, Settings, ShoppingCart, Wallet, Webhook } from 'lucide-react';

export type V2NavItem = {
  name: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  aliases?: string[];
};

// Merchants is out of the nav (it is a redirect stub). Usage is held until a per-developer
// MCP call log exists, so it has no entry.
export const V2_NAV_MAIN: V2NavItem[] = [
  { name: 'Home', href: '/dashboard', icon: House },
  { name: 'Earnings', href: '/earnings', icon: Wallet, aliases: ['/revenue', '/payouts', '/wallet'] },
  { name: 'Orders', href: '/orders', icon: ShoppingCart, aliases: ['/debug-orders'] },
];

export const V2_NAV_DEVELOPERS: V2NavItem[] = [
  ...(SANDBOX_ENABLED ? [{ name: 'Sandbox', href: '/sandbox', icon: FlaskConical }] : []),
  ...(GO_LIVE_ENABLED ? [{ name: 'Go live', href: '/go-live', icon: Rocket }] : []),
  { name: 'API keys', href: '/api-keys', icon: KeyRound },
  { name: 'Webhooks', href: '/webhooks', icon: Webhook },
  { name: 'Logs', href: '/logs', icon: ScrollText, aliases: ['/api-usage', '/analytics', '/endpoints'] },
  { name: 'Docs', href: '/docs', icon: BookOpen, aliases: ['/integration', '/channels', '/protocols'] },
];

export const V2_NAV_BOTTOM: V2NavItem[] = [{ name: 'Settings', href: '/settings', icon: Settings }];

export function isNavItemActive(item: V2NavItem, pathname: string) {
  return [item.href, ...(item.aliases || [])].some(
    (href) => pathname === href || pathname.startsWith(`${href}/`),
  );
}
