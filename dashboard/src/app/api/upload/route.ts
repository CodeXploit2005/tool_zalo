import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const wid = req.headers.get("x-workspace-id") || req.cookies.get("zt_wid")?.value || "default";
    const fileName = req.headers.get("x-file-name") || "file.bin";
    const upstream = await fetch("http://127.0.0.1:3456/api/upload", {
      method: "POST",
      headers: {
        "x-workspace-id": wid,
        "x-file-name": fileName,
        "content-type": "application/octet-stream",
      },
      body: req.body,
      // @ts-expect-error Node fetch requires duplex for streaming ReadableStream body
      duplex: "half",
    });

    const data = await upstream.json();
    return NextResponse.json(data, { status: upstream.status });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message || "Lỗi tải tệp lên máy chủ" },
      { status: 500 }
    );
  }
}
