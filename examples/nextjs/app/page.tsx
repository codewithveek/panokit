import { HotelTour } from './hotel-tour';

// A server component. The tour itself is a client component.
export default function Page() {
  return (
    <main>
      <h1>Harbor Light Hotel</h1>
      <HotelTour src="/tour/tour.json" />
    </main>
  );
}
