import { useState } from 'react';
// Defines <pano-tour>. It loads panokit/ui and the modules the tour asks for on demand.
import 'panokit/element';

const ROOMS = { lobby: 'Lobby', room: 'Deluxe king room', terrace: 'Terrace' };
type Room = keyof typeof ROOMS;

export function App() {
  const [scene, setScene] = useState<Room>('lobby');
  const [views, setViews] = useState(0);

  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: 16, fontFamily: 'system-ui' }}>
      <h1>Harbor Light Hotel</h1>
      <nav aria-label="Rooms" style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {Object.entries(ROOMS).map(([id, title]) => (
          <button
            key={id}
            type="button"
            aria-pressed={scene === id}
            onClick={() => setScene(id as Room)}
          >
            {title}
          </button>
        ))}
      </nav>
      {/* `scene` follows React state; a scene hotspot in the tour updates the state back. */}
      <pano-tour
        src="tour.json"
        scene={scene}
        style={{ display: 'block', height: '70vh', borderRadius: 12, overflow: 'hidden' }}
        onscenechange={(e) => {
          setScene(e.detail.to as Room);
          setViews((n) => n + 1);
        }}
        onerror={(e) => console.warn(e.detail.code, e.detail.message)}
      />
      <p>
        Now showing <strong>{ROOMS[scene]}</strong>. Scenes shown: <output>{views}</output>
      </p>
    </main>
  );
}
