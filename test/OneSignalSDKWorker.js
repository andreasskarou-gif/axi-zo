importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");

// Offline: κρατά αντίγραφο της εφαρμογής. Με ίντερνετ φέρνει πάντα την τελευταία έκδοση (network-first).
// Ανέβασε το CACHE σε κάθε νέα έκδοση ώστε να σβήνονται τα παλιά αντίγραφα.
const CACHE = 'axizotest-v3.5';
// Ηχογραφήσεις που έχει ήδη ακούσει ο χρήστης (τις αποθηκεύει η σελίδα). Δεν σβήνονται σε νέα έκδοση.
const AUDIO_CACHE = 'axizotest-audio';
const CORE = ['./', 'app.css', 'manifest.json', 'logo.png', 'icon-192.png', 'icon-512.png'];

// Όλες οι ηχογραφήσεις (~2,3 MB), ώστε offline να παίζουν και όσες δεν έχει ακούσει ακόμα ο χρήστης.
const AUDIO = [...Array(30)].map((_, i) => `aff-${i + 1}.m4a`).concat(['anchor-reset.m4a', 'anchor-sleep.m4a', 'anchor-worth.m4a']);

self.addEventListener('install', e => {
  e.waitUntil(Promise.all([
    caches.open(CACHE).then(c => c.addAll(CORE)),
    // Μία-μία και χωρίς να αποτυγχάνει η εγκατάσταση αν χαθεί κάποια· όσες υπάρχουν ήδη δεν ξανακατεβαίνουν.
    caches.open(AUDIO_CACHE).then(c => Promise.all(AUDIO.map(f => c.match(f).then(hit => hit || c.add(f)).catch(() => {}))))
  ]));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('axizotest-') && k !== CACHE && k !== AUDIO_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Το iPhone/Android ζητά τα ηχητικά σε κομμάτια (Range). Offline τα κόβουμε από το αποθηκευμένο αρχείο.
async function audioFromCache(req) {
  const url = new URL(req.url);
  const cached = await caches.match(url.origin + url.pathname, { cacheName: AUDIO_CACHE });
  if (!cached) return Response.error();
  const buf = await cached.arrayBuffer();
  const size = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return new Response(buf, { headers: { 'Content-Type': cached.headers.get('Content-Type') || 'audio/mp4' } });
  let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'audio/mp4',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes'
    }
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('.m4a')) {
    e.respondWith(fetch(req).catch(() => audioFromCache(req)));
    return;
  }
  if (req.headers.has('range')) return;
  if (url.pathname.endsWith('.mp3')) return; // ο ήχος ύπνου είναι ~34 MB: δεν αποθηκεύεται στο κινητό
  const key = url.origin + url.pathname; // χωρίς ?v=…&t=… ώστε να μη γεμίζει η μνήμη με αντίγραφα
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(key, copy));
        }
        return res;
      })
      .catch(() => caches.match(key))
  );
});
