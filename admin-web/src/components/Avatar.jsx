import { usePhotoUrl } from "../hooks/usePhotoUrl";

//Same person, same colour
function colorFor(uid) {
    let hash = 0;
    for (const ch of uid) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
    return `hsl(${hash}, 45%, 42%)`;
}

const initials = (name) => (name ?? "").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

export default function Avatar({ uid, name, size = 48, version }) {
    const url = usePhotoUrl(uid, version);
    const circle = { width: size, height: size, borderRadius: "50%", flex: "none" };

    if (url) return <img src={url} alt="" style={{ ...circle, objectFit: "cover" }} />;
    return (
        <div style={{ ...circle, background: colorFor(uid), color: "#fff", fontWeight: 700, fontSize: size * 0.38,
        display: "grid", placeItems: "center" }}>
        {initials(name)}
        </div>
    );
}