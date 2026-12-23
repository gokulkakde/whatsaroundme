import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
const Bucket = process.env.COVER_BUCKET;
const client = Bucket
  ? new S3Client({
      region: process.env.AWS_REGION || "ap-south-1",
      endpoint: process.env.COVER_ENDPOINT || undefined,
      forcePathStyle: !!process.env.COVER_ENDPOINT,
    })
  : null;
const object = (key: string) => ({
  Bucket,
  Key: "localo/covers/" + key + ".webp",
});
export async function putCover(key: string, data: string) {
  if (!client) return { storage: "db", data };
  await client.send(
    new PutObjectCommand({
      ...object(key),
      ContentType: "image/webp",
      Body: Buffer.from(data, "base64"),
    }),
  );
  return { storage: "s3", data: "" };
}
export async function getCover(photo: {
  storage: string;
  key: string;
  data: string;
}) {
  if (photo.storage === "db") return Buffer.from(photo.data, "base64");
  if (!client) throw Error("Cover bucket not configured");
  const r = await client.send(new GetObjectCommand(object(photo.key)));
  if (!r.Body) throw Error("Missing cover");
  return r.Body.transformToByteArray();
}
export async function deleteCover(key: string) {
  if (!client) throw Error("Cover bucket not configured");
  await client.send(new DeleteObjectCommand(object(key)));
}
