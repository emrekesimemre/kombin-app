import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { findAccount, normalizeEmail } from "@/lib/account";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import { User } from "@/models/User";

const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

export const authOptions: NextAuthOptions = {
  providers: [
    ...(clientId && clientSecret ? [GoogleProvider({ clientId, clientSecret })] : []),
    CredentialsProvider({
      name: "Giriş Yap",
      credentials: {
        email: { label: "E-posta", type: "email" },
        password: { label: "Şifre", type: "password" },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email);
        if (!email || !credentials?.password) {
          throw new Error("Eksik bilgi");
        }

        await connectDB();
        const user = await findAccount(email);

        if (!user) {
          throw new Error("E-posta veya şifre hatalı.");
        }
        if (!user.password) {
          throw new Error("Bu hesap için Google ile Devam Et seçeneğini kullan.");
        }

        const isMatch = await bcrypt.compare(credentials.password, user.password);
        if (!isMatch) {
          throw new Error("E-posta veya şifre hatalı.");
        }

        return { id: user._id.toString(), name: user.name, email: user.email };
      },
    }),
  ],
  callbacks: {
    async session({ session, token }) {
      // A JWT from a deleted account must not grant access after re-registration.
      await connectDB();
      if (!token.sub || !token.email || !await User.exists({ _id: token.sub, email: token.email })) {
        return {} as typeof session;
      }
      return session;
    },
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      const email = normalizeEmail(profile?.email);
      if (!email || !profile || !("email_verified" in profile) || profile.email_verified !== true) {
        return false;
      }

      try {
        await connectDB();
        const existing = await findAccount(email);
        const record = existing ?? await User.findOneAndUpdate(
          { email },
          { $setOnInsert: { email, name: user.name?.trim() || email.split("@")[0], provider: "google" } },
          { upsert: true, returnDocument: "after", runValidators: true },
        );
        if (!record) return false;
        user.id = record._id.toString();
        user.email = record.email;
        user.name = record.name;
        return true;
      } catch {
        return false;
      }
    },
  },
  session: { strategy: "jwt" },
  secret: process.env.NEXTAUTH_SECRET,
  pages: { signIn: "/login", error: "/login" },
};
