import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AudioPlayerProvider } from './store/audioPlayer';
import { BookmarksProvider } from './store/bookmarks';
import { PreferencesProvider } from './store/preferences';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PreferencesProvider>
      <BookmarksProvider>
        <AudioPlayerProvider>
          <App />
        </AudioPlayerProvider>
      </BookmarksProvider>
    </PreferencesProvider>
  </StrictMode>,
);
