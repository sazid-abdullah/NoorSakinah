import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BookmarksProvider } from './store/bookmarks';
import { PreferencesProvider } from './store/preferences';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PreferencesProvider>
      <BookmarksProvider>
        <App />
      </BookmarksProvider>
    </PreferencesProvider>
  </StrictMode>,
);
