import { PORTAL_ORIGIN } from '@/lib/developer-journey';
import { webhookReference } from '@/lib/public-webhooks';

export const dynamic = 'force-static';

export function GET() {
  return Response.json(webhookReference, {
    headers: {
      Link: `<${PORTAL_ORIGIN}/reference/webhooks>; rel="describedby"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
