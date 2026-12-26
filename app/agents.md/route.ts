import { buildAgentGuide, GUIDE_URL } from '@/lib/agent-guide';
import { PORTAL_ORIGIN } from '@/lib/developer-journey';

export const dynamic = 'force-static';

export function GET() {
  return new Response(buildAgentGuide(), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Link: `<${GUIDE_URL}>; rel="canonical", <${PORTAL_ORIGIN}/llms.txt>; rel="describedby"`,
    },
  });
}
