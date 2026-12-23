import { getCover } from "@/features/storage";
import { photos } from "@/db/schema";
import { db } from "@/db";
import { eq } from "drizzle-orm";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const [image] = await db.select().from(photos).where(eq(photos.key, key));
  if (!image) return new Response(null, { status: 404 });
  try {
    return new Response(new Uint8Array(await getCover(image)), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public,max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
