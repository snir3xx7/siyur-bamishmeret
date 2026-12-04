import { useEffect, useRef, type ReactNode } from 'react';
import { SITE } from '../config/site';
import { useApp } from './context';
import { assetUrl } from './data';

export function Shell({ children }: { children: ReactNode }) {
  const { openSettings } = useApp();
  const menu = useRef<HTMLDetailsElement>(null);
  // סגירת התפריט בלחיצה מחוצה לו
  useEffect(() => {
    const on = (e: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.removeAttribute('open');
    };
    const close = () => menu.current?.removeAttribute('open');
    document.addEventListener('pointerdown', on);
    window.addEventListener('hashchange', close);
    return () => {
      document.removeEventListener('pointerdown', on);
      window.removeEventListener('hashchange', close);
    };
  }, []);
  return (
    <>
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
        דילוג לתוכן
      </a>
      <nav className="topnav" aria-label="ניווט ראשי">
        <a className="brand" href="#/">
          <img src={assetUrl('icons/icon.svg')} alt="" />
          {SITE.name}
        </a>
        <span className="spacer" />
        <a className="btn small help-link" href="#/help">❓ איך משחקים</a>
        {/* כל השאר בתפריט אחד – פחות כפתורים במסך */}
        <details className="nav-menu" ref={menu}>
          <summary className="btn small" aria-label="תפריט">☰ תפריט</summary>
          <div className="nav-pop" onClick={() => menu.current?.removeAttribute('open')}>
            <a href="#/catalog">📋 כל התרחישים</a>
            <a href="#/shift">🚓 משמרת מלאה</a>
            <a href="#/history">🕘 היסטוריה</a>
            <a href="#/officer">👮 הדמות והתחנה שלי</a>
            <a href="#/instructor">🎓 למדריך</a>
            <a href="#/about">ℹ אודות</a>
            <button type="button" onClick={() => openSettings(true)} aria-haspopup="dialog">
              ⚙ הגדרות
            </button>
          </div>
        </details>
      </nav>
      <main id="main" className="page" tabIndex={-1}>
        {children}
      </main>
      <footer className="footer">
        <div className="footer-credit" data-testid="footer-credit">{SITE.creditLine}</div>
        {SITE.disclaimer}.
      </footer>
    </>
  );
}
