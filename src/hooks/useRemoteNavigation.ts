import { useEffect } from 'react';

interface RemoteOptions {
  onBack: () => void;
  onHome: () => void;
  onPlayPause?: () => void;
}

/**
 * Spatial D-Pad / Android TV Remote keyboard navigation.
 * Supports ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Enter/OK, Escape/Backspace (Back),
 * Home, and MediaPlayPause.
 */
export function useRemoteNavigation({ onBack, onHome, onPlayPause }: RemoteOptions) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.key === 'Home') {
        if (!isTyping) {
          e.preventDefault();
          onHome();
        }
        return;
      }

      if (e.key === 'MediaPlayPause') {
        e.preventDefault();
        onPlayPause?.();
        return;
      }

      if (e.key === 'Escape' || (e.key === 'Backspace' && !isTyping)) {
        e.preventDefault();
        onBack();
        return;
      }

      if (isTyping) return;

      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        return;
      }

      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>('[data-focusable="true"]')
      ).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && !el.hasAttribute('disabled');
      });

      if (nodes.length === 0) return;

      const active = document.activeElement as HTMLElement | null;
      if (!active || !nodes.includes(active)) {
        e.preventDefault();
        nodes[0].focus();
        nodes[0].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        return;
      }

      const a = active.getBoundingClientRect();
      const acx = a.left + a.width / 2;
      const acy = a.top + a.height / 2;

      let best: HTMLElement | null = null;
      let bestScore = Infinity;

      for (const node of nodes) {
        if (node === active) continue;
        const b = node.getBoundingClientRect();
        const bcx = b.left + b.width / 2;
        const bcy = b.top + b.height / 2;
        const dx = bcx - acx;
        const dy = bcy - acy;

        if (e.key === 'ArrowRight' && dx <= 12) continue;
        if (e.key === 'ArrowLeft' && dx >= -12) continue;
        if (e.key === 'ArrowDown' && dy <= 12) continue;
        if (e.key === 'ArrowUp' && dy >= -12) continue;

        const primary = e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? Math.abs(dx) : Math.abs(dy);
        const secondary = e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? Math.abs(dy) : Math.abs(dx);
        const score = primary + secondary * 2.4;

        if (score < bestScore) {
          bestScore = score;
          best = node;
        }
      }

      if (best) {
        e.preventDefault();
        best.focus();
        best.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onBack, onHome, onPlayPause]);
}
