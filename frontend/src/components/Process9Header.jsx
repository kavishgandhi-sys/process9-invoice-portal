export default function Process9Header() {
  return (
    <header
      style={{
        width: "100%",
        boxSizing: "border-box",
        padding: "16px 30px",
        background: "#ffffff",
        borderBottom: "1px solid #e2e8f0",
        display: "flex",
        alignItems: "center",
        minHeight: "76px"
      }}
    >
      <img
        src="/process9-logo.webp"
        alt="Process9"
        style={{
          width: "auto",
          height: "48px",
          maxWidth: "220px",
          objectFit: "contain"
        }}
      />
    </header>
  );
}