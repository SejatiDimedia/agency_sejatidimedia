import { NextRequest, NextResponse } from 'next/server';
import {
  getGlobalNdaBlur,
  setGlobalNdaBlur,
  getGlobalNdaProjectSlugs,
  setGlobalNdaProjectSlugs,
  getGlobalFeaturedProjectSlugs,
  setGlobalFeaturedProjectSlugs,
  triggerPortfolioRebuild,
} from '@/lib/server-template';
import { getProjects } from '@/lib/api/glio-projects';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ndaBlurEnabled = await getGlobalNdaBlur();
  const ndaProjectSlugs = await getGlobalNdaProjectSlugs();
  const featuredProjectSlugs = await getGlobalFeaturedProjectSlugs();
  const projects = await getProjects({ includeDrafts: true });

  const res = NextResponse.json({
    success: true,
    ndaBlurEnabled,
    ndaProjectSlugs,
    featuredProjectSlugs,
    projects,
  });
  res.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
  return res;
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (session?.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, error: 'Akses ditolak: Hanya administrator yang diizinkan.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { ndaBlurEnabled, ndaProjectSlugs, featuredProjectSlugs } = body;

    if (typeof ndaBlurEnabled === 'boolean') {
      await setGlobalNdaBlur(ndaBlurEnabled);
    }

    if (Array.isArray(ndaProjectSlugs)) {
      await setGlobalNdaProjectSlugs(ndaProjectSlugs);
    }

    if (Array.isArray(featuredProjectSlugs)) {
      await setGlobalFeaturedProjectSlugs(featuredProjectSlugs);
    }

    try {
      revalidatePath('/', 'page');
      revalidatePath('/projects', 'page');
      revalidatePath('/projects/[slug]', 'page');
      revalidatePath('/portal/portfolio', 'page');
    } catch {
      // Revalidation fallback
    }

    const currentNdaBlur = await getGlobalNdaBlur();
    const currentSlugs = await getGlobalNdaProjectSlugs();
    const currentFeatured = await getGlobalFeaturedProjectSlugs();

    // Trigger GitHub Actions repository_dispatch rebuild on external portfolio repo
    const githubDispatchTriggered = await triggerPortfolioRebuild();

    // Notify external portfolio apps (e.g. Next.js on-demand revalidate webhook)
    const webhookUrlsRaw = process.env.EXTERNAL_PORTFOLIO_WEBHOOK_URL || '';
    const webhookUrls = webhookUrlsRaw
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);

    let webhookTriggered = false;
    if (webhookUrls.length > 0) {
      const secret = process.env.EXTERNAL_PORTFOLIO_WEBHOOK_SECRET || '';
      const payload = JSON.stringify({
        event: 'portfolio.nda_updated',
        ndaBlurEnabled: currentNdaBlur,
        ndaProjectSlugs: currentSlugs,
        featuredProjectSlugs: currentFeatured,
        updatedAt: new Date().toISOString(),
      });

      const results = await Promise.allSettled(
        webhookUrls.map((url) =>
          fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(secret
                ? {
                    Authorization: `Bearer ${secret}`,
                    'x-webhook-secret': secret,
                  }
                : {}),
            },
            body: payload,
            signal: AbortSignal.timeout(5000),
          })
        )
      );
      webhookTriggered = results.some((r) => r.status === 'fulfilled' && r.value.ok);
    }

    const res = NextResponse.json({
      success: true,
      ndaBlurEnabled: currentNdaBlur,
      ndaProjectSlugs: currentSlugs,
      featuredProjectSlugs: currentFeatured,
      webhookTriggered,
      githubDispatchTriggered,
    });
    return res;
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Server error' }, { status: 500 });
  }
}

