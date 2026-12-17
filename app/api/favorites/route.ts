import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { isStoredPhotoId, presentPhoto, storedPhoto } from '@/lib/cloudinary';
import { Favorite } from '@/models/Favorite';
import { Cloth } from '@/models/Cloth';
import { isObjectIdOrHexString } from 'mongoose';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({ error: 'Giriş yapmalısın' }, { status: 401 });

    const { mood, explanation, clothIds } = (await req.json().catch(() => null)) ?? {};
    if (
      !Array.isArray(clothIds) ||
      clothIds.length === 0 ||
      !clothIds.every((id) => typeof id === 'string' && isObjectIdOrHexString(id))
    ) {
      return NextResponse.json({ error: 'Geçerli kıyafetler seçmelisin.' }, { status: 400 });
    }

    const uniqueIds = [...new Set(clothIds.map((id: string) => id.toLowerCase()))];
    const userEmail = session.user.email;
    await connectDB();
    const ownedCount = await Cloth.countDocuments({ userEmail, ...storedPhoto, _id: { $in: uniqueIds } });
    if (ownedCount !== uniqueIds.length) {
      return NextResponse.json({ error: 'Seçilen kıyafetlere erişilemiyor.' }, { status: 403 });
    }

    const newFav = await Favorite.create({ userEmail, mood, explanation, clothIds: uniqueIds });
    return NextResponse.json({ success: true, data: newFav });
  } catch (error) {
    console.error('Favorites POST error:', error);
    return NextResponse.json({ error: 'Kaydedilemedi' }, { status: 500 });
  }
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({ error: 'Giriş yapmalısın' }, { status: 401 });

    await connectDB();
    const favs = await Favorite.find({ userEmail: session.user.email })
      .populate({
        path: 'clothIds',
        model: Cloth,
        match: { userEmail: session.user.email, ...storedPhoto },
        select: '_id category colors season moods tags publicId',
      })
      .sort({ createdAt: -1 })
      .lean<Array<{ clothIds?: Array<{ publicId?: unknown } | null> }>>();

    const data = favs.map(favorite => ({
      ...favorite,
      clothIds: (favorite.clothIds ?? [])
        .filter((item): item is { publicId: string } => Boolean(item && isStoredPhotoId(item.publicId)))
        .map(presentPhoto),
    }));
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Favorites GET error:', error);
    return NextResponse.json({ error: 'Favoriler getirilemedi' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Giriş yapmalısın' }, { status: 401 });
    }

    const ids = new URL(req.url).searchParams.getAll('id');
    if (ids.length !== 1 || !isObjectIdOrHexString(ids[0])) {
      return NextResponse.json({ error: 'Geçersiz favori kimliği.' }, { status: 400 });
    }

    await connectDB();
    const deleted = await Favorite.findOneAndDelete({ _id: ids[0], userEmail: session.user.email });
    if (!deleted) {
      return NextResponse.json({ error: 'Favori bulunamadı.' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Favori silinemedi.' }, { status: 500 });
  }
}
