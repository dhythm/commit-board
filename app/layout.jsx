import './globals.css';

export const metadata = { title: '公言ボード | commit-board', icons: { icon: 'data:,' } };
export const viewport = { themeColor: '#F7F6F3' };

export default function Layout({ children }) {
  return <html lang="ja"><body>
  <svg className="symbols" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
    <symbol id="leaf" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M3 8h5v2h3v4H8v-2H5v-2H3zm10 0h3V5h6v5h-3v3h-4v3h-2v5h-3v-7h3z"/></symbol>
    <symbol id="calendar" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/></symbol>
    <symbol id="edit" viewBox="0 0 24 24"><path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4"/></symbol>
    <symbol id="plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
    <symbol id="grid" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></symbol>
    <symbol id="check" viewBox="0 0 24 24"><path d="m5 12 4.5 4.5L19 7"/></symbol>
    <symbol id="heart" viewBox="0 0 24 24"><path d="M12 20 4 12C-1 6 6 0 12 7c6-7 13-1 8 5Z"/></symbol>
  </defs></svg>
    {children}
  </body></html>;
}
