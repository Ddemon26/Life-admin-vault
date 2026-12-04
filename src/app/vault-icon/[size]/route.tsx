import { ImageResponse } from "next/og";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/vault-icon/[size]">,
) {
  const { size } = await params;
  if (size !== "192" && size !== "512")
    return new Response(null, { status: 404 });
  const pixels = Number(size);
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: "100%",
        height: "100%",
        background: "#1e2e62",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: pixels * 0.055,
          width: pixels * 0.4,
          height: pixels * 0.46,
          borderRadius: pixels * 0.07,
          background: "#ffffff",
        }}
      >
        <div
          style={{
            display: "flex",
            width: pixels * 0.22,
            height: pixels * 0.028,
            borderRadius: 20,
            background: "#1e2e62",
          }}
        />
        <div
          style={{
            display: "flex",
            width: pixels * 0.22,
            height: pixels * 0.028,
            borderRadius: 20,
            background: "#1e2e62",
          }}
        />
        <div
          style={{
            display: "flex",
            alignSelf: "flex-start",
            marginLeft: pixels * 0.09,
            width: pixels * 0.12,
            height: pixels * 0.028,
            borderRadius: 20,
            background: "#1e2e62",
          }}
        />
      </div>
    </div>,
    { width: pixels, height: pixels },
  );
}
