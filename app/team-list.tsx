import Link from 'next/link';
import type { TeamSummary } from '../lib/types';

export function TeamList({ teams }: { teams: TeamSummary[] }) {
  return (
    <ul className="team-list">
      {teams.map((team) => (
        <li key={team.id}>
          <Link href={`/teams/${encodeURIComponent(team.id)}`}>
            {team.name}
          </Link>{' '}
          · {team.memberCount}人
        </li>
      ))}
    </ul>
  );
}
