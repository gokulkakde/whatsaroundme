import { putCover } from "@/features/storage";
import sharp from "sharp";
import { current } from "@/features/service";
import { photos } from "@/db/schema";
import { db } from "@/db";
import { and, eq, gt, count } from "drizzle-orm";

export async function POST(req: Request) {
  const fail = (message: string, status = 400) =>
    Response.json({ message }, { status });
  if (req.headers.get("sec-fetch-site") === "cross-site")
    return fail("Invalid request", 403);
  const user = await current();
  if (!user) return fail("Please sign in again", 401);
  const size = Number(req.headers.get("content-length"));
  if (!size || size > 5242880) return fail("Choose an image up to 5 MB", 413);
  const [recent] = await db
    .select({ n: count() })
    .from(photos)
    .where(
      and(
        eq(photos.uid, user.id),
        gt(photos.created, new Date(Date.now() - 3600000)),
      ),
    );
  if (recent.n >= 20)
    return fail("Upload limit reached. Try again later.", 429);
  let data: string;
  try {
    const image = sharp(Buffer.from(await req.arrayBuffer()), {
      limitInputPixels: 25000000,
    });
    const meta = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format) || (meta.pages || 1) > 1)
      throw Error();
    data = (
      await image
        .rotate()
        .resize(1280, 720, {
          fit: "cover",
          position: req.headers.get("x-crop") === "top" ? "top" : "centre",
        })
        .webp({ quality: 82 })
        .toBuffer()
    ).toString("base64");
  } catch {
    return fail("Use a valid JPG, PNG or WebP up to 25 megapixels.");
  }
  const key = crypto.randomUUID();
  try {
    const stored = await putCover(key, data);
    await db.insert(photos).values({ key, uid: user.id, ...stored });
  } catch {
    return fail("Cover storage unavailable. Please retry.", 503);
  }
  return Response.json({ url: "/api/photos/" + key });
}
