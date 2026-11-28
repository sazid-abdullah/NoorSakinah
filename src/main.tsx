import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AudioPlayerProvider } from './store/audioPlayer';
import { AuthSyncProvider } from './store/authSync';
import { BookmarksProvider } from './store/bookmarks';
import { PreferencesProvider } from './store/preferences';
import { WorshipTrackerProvider } from './store/worshipTracker';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PreferencesProvider>
      <BookmarksProvider>
        <WorshipTrackerProvider>
          <AuthSyncProvider>
            <AudioPlayerProvider>
              <App />
            </AudioPlayerProvider>
          </AuthSyncProvider>
        </WorshipTrackerProvider>
      </BookmarksProvider>
    </PreferencesProvider>
  </StrictMode>,
);
