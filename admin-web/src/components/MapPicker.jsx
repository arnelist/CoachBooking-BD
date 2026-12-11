import { useEffect } from "react";
import { MapContainer, TileLayer, CircleMarker, Circle, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";

const VILNIUS = [54.6872, 25.2797];

function ClickToPick({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

//Moves the map when the coordinates are typed or pasted into the fields
function Follow({ position }) {
  const map = useMap();
  useEffect(() => {
    if (!position) return;
    map.invalidateSize(); //the form may have changed the size of the map after it was created
    map.setView(position, Math.max(map.getZoom(), 15));
  }, [map, position]);
  return null;
}

//Click on the map to choose the place. The circle shows the check-in radius.
//latitude, longitude and radius are the form values (strings), onPick gets the new numbers
export default function MapPicker({ latitude, longitude, radius, onPick }) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const valid = latitude !== "" && longitude !== "" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const position = valid ? [lat, lng] : null;
  const meters = Number(radius) > 0 ? Number(radius) : 150;

  return (
    <MapContainer center={position ?? VILNIUS} zoom={position ? 16 : 12} className="map-picker">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ClickToPick onPick={(la, ln) => onPick(la.toFixed(6), ln.toFixed(6))} />
      <Follow position={position} />
      {position && (
        <>
          <Circle center={position} radius={meters} />
          <CircleMarker center={position} radius={6} />
        </>
      )}
    </MapContainer>
  );
}
