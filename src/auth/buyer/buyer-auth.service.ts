import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { GoogleIdTokenVerifier } from './google-id-token.js';
import { BuyerSessionsService } from './buyer-sessions.service.js';

const profileFields = {
  id: true,
  email: true,
  name: true,
  picture: true,
} as const;

@Injectable()
export class BuyerAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly google: GoogleIdTokenVerifier,
    private readonly sessions: BuyerSessionsService,
  ) {}

  async signInWithGoogle(idToken: string) {
    const profile = await this.google.verify(idToken);
    const buyer = await this.prisma.buyer.upsert({
      where: { googleSub: profile.sub },
      update: {
        email: profile.email,
        emailVerified: profile.emailVerified,
        name: profile.name,
        picture: profile.picture,
      },
      create: {
        googleSub: profile.sub,
        email: profile.email,
        emailVerified: profile.emailVerified,
        name: profile.name,
        picture: profile.picture,
      },
      select: profileFields,
    });
    const tokens = await this.sessions.start(buyer.id);
    return { ...tokens, buyer };
  }

  profile(id: string) {
    return this.prisma.buyer.findUniqueOrThrow({
      where: { id },
      select: profileFields,
    });
  }
}
