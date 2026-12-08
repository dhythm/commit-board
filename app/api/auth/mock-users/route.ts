import { respond } from '../../../../lib/api';
import { listMockUsers } from '../../../../lib/auth';

export function GET() {
  return respond(listMockUsers);
}
