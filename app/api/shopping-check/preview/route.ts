import { getServerSession } from 'next-auth';
import { isObjectIdOrHexString } from 'mongoose';
import { authOptions } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { Cloth } from '@/models/Cloth';

export async function GET(request: Request) {
  const userEmail = (await getServerSession(authOptions))?.user?.email;
  if (!userEmail) return new Response(null, { status: 401 });
  const id = new URL(request.url).searchParams.get('id');
  if (!isObjectIdOrHexString(id)) return new Response(null, { status: 400 });
  await connectDB();
  const item = await Cloth.findOne({ _id: id, userEmail }).select('imageUrl');
  const image = /^data:(image\/(?:jpeg|png|webp|heic|heif));base64,(.+)$/i.exec(item?.imageUrl ?? '');
  if (!image) return new Response(null, { status: 404 });
  return new Response(Buffer.from(image[2], 'base64'), {
    headers: { 'Content-Type': image[1], 'X-Content-Type-Options': 'nosniff' },
  });
}
