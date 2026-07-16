'use client';

/** Tab navigation across the authenticated settings areas. */
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/account', label: 'Profile' },
  { href: '/account/wallet', label: 'Wallet' },
  { href: '/account/referral', label: 'Referral' },
] as const;

export function AccountNav() {
  const pathname = usePathname();
  return (
    <nav className="account-tabs" aria-label="Account settings">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={pathname === tab.href ? 'account-tab account-tab--active' : 'account-tab'}
          aria-current={pathname === tab.href ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
