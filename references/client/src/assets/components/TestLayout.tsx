import React, { useEffect, ReactNode } from 'react';

interface TestLayoutProps {
  children: ReactNode;
}

const MAIN_SELECTOR = '.main-container, .listening-main-container';
const BAR_SELECTOR = '.bottom-status, .exam-system-footer';

/**
 * Measures the real exam chrome and publishes it as CSS variables:
 *   --exam-main-height     space between the top of the content area and the top of the fixed
 *                          bottom bars (progress bar + system footer)
 *   --exam-bottom-overlap  how far .full-test-body extends underneath those bars
 *   --exam-content-end-gap padding at the end of scrollable text (see measure())
 *   --exam-menu-bottom     bottom edge of the top menu bar; side panels start below it
 *
 * The old layout hard-coded `100vh - 92px - 64px`, but the header and the fixed bottom bars are
 * taller than that, so the end of the scrollable text sat underneath the progress bar and a huge
 * padding-bottom (220px) was used to compensate.
 */
function useExamChromeMetrics() {
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;

    const measure = () => {
      frame = 0;

      // The highest visible fixed bar defines where usable space ends.
      let barsTop = window.innerHeight;
      document.querySelectorAll<HTMLElement>(BAR_SELECTOR).forEach((bar) => {
        const rect = bar.getBoundingClientRect();
        if (rect.height > 0 && rect.top < barsTop) barsTop = rect.top;
      });

      const main = Array.from(document.querySelectorAll<HTMLElement>(MAIN_SELECTOR)).find(
        (el) => el.getBoundingClientRect().height > 0
      );
      if (main) {
        const top = main.getBoundingClientRect().top;
        root.style.setProperty('--exam-main-height', `${Math.max(240, Math.floor(barsTop - top))}px`);
      }

      // Space to keep free at the end of scrollable text.
      //  - panels scroll internally (main area already ends above the bars): a small breathing gap;
      //  - the whole page scrolls (narrow screens / big fonts): the text must also clear the bars,
      //    otherwise the last lines can never be scrolled out from underneath them.
      const barsHeight = Math.max(0, Math.ceil(window.innerHeight - barsTop));
      const pageScrolls = document.documentElement.scrollHeight - window.innerHeight > 2;
      root.style.setProperty('--exam-content-end-gap', `${pageScrolls ? barsHeight + 28 : 48}px`);

      // Side panels (Notes / Explanation / Dictation) start below the top menu bar so they never cover it.
      const menu = Array.from(document.querySelectorAll<HTMLElement>('.top-menu-simple')).find(
        (el) => el.getBoundingClientRect().height > 0
      );
      root.style.setProperty('--exam-menu-bottom', `${menu ? Math.max(0, Math.round(menu.getBoundingClientRect().bottom)) : 0}px`);

      const body = document.querySelector<HTMLElement>('.full-test-body');
      if (body) {
        const overlap = Math.max(0, Math.ceil(body.getBoundingClientRect().bottom - barsTop));
        root.style.setProperty('--exam-bottom-overlap', `${overlap}px`);
      }
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    const watched = new Set<Element>();
    const watch = () => {
      document
        .querySelectorAll(`${BAR_SELECTOR}, .top-menu-simple, .header-section, .page-content, ${MAIN_SELECTOR}`)
        .forEach((el) => {
          if (!watched.has(el)) {
            watched.add(el);
            resizeObserver?.observe(el);
          }
        });
      schedule();
    };

    // Bars/headers mount after this component, so pick them up as the page renders.
    const mutationObserver = new MutationObserver(watch);
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    watch();
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    const lateChecks = [200, 800, 2000].map((ms) => window.setTimeout(schedule, ms));
    document.fonts?.ready.then(schedule).catch(() => undefined);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      lateChecks.forEach((id) => window.clearTimeout(id));
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      root.style.removeProperty('--exam-main-height');
      root.style.removeProperty('--exam-bottom-overlap');
      root.style.removeProperty('--exam-content-end-gap');
      root.style.removeProperty('--exam-menu-bottom');
    };
  }, []);
}

/**
 * Layout này quản lý việc áp dụng và dọn dẹp các class CSS cho font size
 * khi người dùng ở trong các trang làm bài thi.
 */
const TestLayout: React.FC<TestLayoutProps> = ({ children }) => {
  useExamChromeMetrics();

  useEffect(() => {
    const savedTextSize = localStorage.getItem('textSize') || 'regular';

    document.body.classList.remove('text-large', 'text-extra-large');

    if (savedTextSize === 'large') {
      document.body.classList.add('text-large');
    } else if (savedTextSize === 'extra-large') {
      document.body.classList.add('text-extra-large');
    }

    return () => {
      console.log('Cleaning up text size classes...');
      document.body.classList.remove('text-large', 'text-extra-large');
    };
  }, []);

  return <>{children}</>;
};

export default TestLayout;
