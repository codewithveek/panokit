// Shows what the tour's Book button sent. A real booking engine checks availability again.
const q = new URLSearchParams(location.search);
const dl = document.getElementById('summary');
for (const [label, key] of [
  ['Room type', 'room'],
  ['Check-in', 'in'],
  ['Check-out', 'out'],
]) {
  const dt = document.createElement('dt');
  const dd = document.createElement('dd');
  dt.textContent = label;
  dd.textContent = q.get(key) || '—';
  dl.append(dt, dd);
}
