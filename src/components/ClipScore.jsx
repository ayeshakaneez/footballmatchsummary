export default function ClipScore({ notice, children }) {
  return notice
    ? <span style={{ fontSize: 14, textAlign: 'center', fontWeight: 600 }}>{notice}</span>
    : children;
}
