import type { Metadata } from 'next';
import { gameBrand } from '@pokentara/config';
import { SitePage } from '../../components/SitePage';

export const metadata: Metadata = {
  title: `Roadmap${gameBrand.website.metaTitleSuffix}`,
};

const roadmap = [
  {
    title: 'Accounts & profiles',
    body: 'Secure sign-in, character identity and referral links.',
  },
  {
    title: 'Living multiplayer towns',
    body: 'Shared world channels, presence and chat.',
  },
  {
    title: 'Original creatures',
    body: 'Discover, bond with and journey alongside original companions.',
  },
  {
    title: 'Battles & progression',
    body: 'Server-authoritative encounters, growth and transformation.',
  },
  {
    title: 'Player economy',
    body: `Shops, crafting and a fully audited ${gameBrand.softCurrency.symbol} ledger.`,
  },
  {
    title: 'Social play',
    body: 'Friends, parties, secure gifting and atomic trading.',
  },
];

export default function RoadmapPage() {
  return (
    <SitePage title="Roadmap">
      <p>
        These systems are designed and scheduled, but intentionally not shipped until they can be
        done properly: server-authoritative, secure and fair. Nothing below is available yet.
      </p>
      <div className="site-roadmap">
        {roadmap.map((item) => (
          <section className="site-roadmap__item" key={item.title}>
            <h2>{item.title}</h2>
            <p>{item.body}</p>
          </section>
        ))}
      </div>
    </SitePage>
  );
}
