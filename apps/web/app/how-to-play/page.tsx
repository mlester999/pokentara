import type { Metadata } from 'next';
import { gameBrand } from '@pokentara/config';
import { SitePage } from '../../components/SitePage';
import { siteConfig } from '../../lib/site-config';

export const metadata: Metadata = {
  title: `How to Play${gameBrand.website.metaTitleSuffix}`,
};

export default function HowToPlayPage() {
  return (
    <SitePage title="How to Play">
      <p>
        {gameBrand.name} runs directly in your browser — no download, no install. The current
        development build drops you into Dawnroot Crossing, the first town of an original world that
        grows with every update.
      </p>

      <h2>Desktop controls</h2>
      <table className="site-table">
        <thead>
          <tr>
            <th scope="col">Input</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrow keys
            </td>
            <td>Move (walk)</td>
          </tr>
          <tr>
            <td>
              Hold <kbd>Shift</kbd>
            </td>
            <td>Run while moving</td>
          </tr>
          <tr>
            <td>
              <kbd>E</kbd>
            </td>
            <td>Interact — talk, inspect, enter doors</td>
          </tr>
          <tr>
            <td>
              <kbd>Esc</kbd>
            </td>
            <td>Open the Game Menu, or close the top interface</td>
          </tr>
        </tbody>
      </table>

      <h2>Touch controls</h2>
      <p>
        On phones and tablets a virtual joystick sits in the lower-left corner: a gentle tilt walks,
        pushing it near its edge runs. When something nearby can be interacted with, a contextual
        button appears in the lower-right corner with the matching action — Talk, Inspect and so on.
        It hides itself when nothing is in range.
      </p>

      <h2>What you can do today</h2>
      <ul>
        <li>Explore Dawnroot Crossing — the plaza, the fountain square, the pond and the lodge.</li>
        <li>Step inside Dawnroot Lodge, meet Keeper Maren and look around the room.</li>
        <li>Meet Warden Sefa and hear what the crossing is preparing for.</li>
        <li>Read the notice board for word from the wardens.</li>
        <li>
          Tune settings — audio volumes and mutes, reduced motion, touch controls, interface scale —
          from the Game Menu.
        </li>
      </ul>
      <p>
        {gameBrand.name} is designed as an online world, so the Game Menu never pauses the game — it
        simply holds your own character still while it is open.
      </p>
      <p>
        Creatures, battles, trading and multiplayer towns arrive in later updates; see the{' '}
        <a href={siteConfig.nav.roadmap}>roadmap</a> for what is planned.
      </p>
    </SitePage>
  );
}
