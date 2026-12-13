/**
 * Build-time feature flags.
 *
 * NEXT_PUBLIC_* values are inlined by `next build`, so a flag is fixed per image: the
 * Dockerfile ARG and the deploy workflow's --build-arg decide it, not the Cloud Run env.
 *
 * To keep a flagged-off module OUT of the bundle (not merely unrendered), gate its
 * `require` on the literal `process.env.NEXT_PUBLIC_FEATURE_PORTAL_V2 === 'true'`
 * expression at the call site: webpack folds that constant and drops the dead branch.
 * A boolean imported from here can't be folded across modules.
 */
export const PORTAL_V2_ENABLED = process.env.NEXT_PUBLIC_FEATURE_PORTAL_V2 === 'true';

// Release the onboarding UI independently of both the portal redesign and gateway CORS.
export const SANDBOX_ENABLED = process.env.NEXT_PUBLIC_FEATURE_SANDBOX === 'true';
export const SANDBOX_BROWSER_SEARCH = process.env.NEXT_PUBLIC_SANDBOX_BROWSER_SEARCH === 'true';
