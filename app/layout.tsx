import '@fontsource/shippori-mincho-b1/500.css';
import '@fontsource/shippori-mincho-b1/800.css';
import '@fontsource/zen-kaku-gothic-new/400.css';
import '@fontsource/zen-kaku-gothic-new/700.css';
import './globals.css';
import { BoardProvider } from './board-context';

export const metadata = {
  title: '公言ボード | commit-board',
  icons: { icon: 'data:,' },
};
export const viewport = { themeColor: '#DDE2DA' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <svg
          className="symbols"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <symbol id="check" viewBox="0 0 24 24">
              <path d="m5 12 4.5 4.5L19 7" />
            </symbol>
            <symbol id="heart" viewBox="0 0 24 24">
              <path d="M12 20 4 12C-1 6 6 0 12 7c6-7 13-1 8 5Z" />
            </symbol>
            <symbol id="search" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </symbol>
            <symbol id="close" viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6 6 18" />
            </symbol>
          </defs>
        </svg>
        <BoardProvider>{children}</BoardProvider>
      </body>
    </html>
  );
}
