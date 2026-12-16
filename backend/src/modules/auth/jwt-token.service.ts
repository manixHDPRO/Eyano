import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import jwt, { JsonWebTokenError } from "jsonwebtoken";
import type { SignOptions } from "jsonwebtoken";
import type { AccessTokenPayload, VerifiedAccessToken } from "./auth.types";

@Injectable()
export class JwtTokenService {
  private readonly secret: string;
  /** Clé distincte pour l'étape « code de vérification » : ce jeton n'ouvre jamais l'API. */
  private readonly challengeSecret: string;

  constructor(config: ConfigService) {
    this.secret = config.getOrThrow<string>("auth.jwtSecret");
    this.challengeSecret = createHash("sha256").update(`eyano-2fa-challenge:${this.secret}`).digest("hex");
  }

  signChallenge(userId: string, expiresInSeconds: number): string {
    return jwt.sign({ sub: userId, typ: CHALLENGE_TYPE }, this.challengeSecret, {
      algorithm: "HS256",
      expiresIn: expiresInSeconds,
    });
  }

  /** Renvoie l'identifiant de l'utilisateur ; lève une erreur si le jeton est invalide ou expiré. */
  verifyChallenge(token: string): string {
    const decoded = jwt.verify(token, this.challengeSecret, { algorithms: ["HS256"] });
    if (typeof decoded === "string" || typeof decoded.sub !== "string" || decoded.typ !== CHALLENGE_TYPE) {
      throw new JsonWebTokenError("Jeton de vérification invalide.");
    }
    return decoded.sub;
  }

  sign(payload: AccessTokenPayload, expiresIn: SignOptions["expiresIn"]): string {
    return jwt.sign(payload, this.secret, { algorithm: "HS256", expiresIn });
  }

  verify(token: string): VerifiedAccessToken {
    const decoded = jwt.verify(token, this.secret, { algorithms: ["HS256"] });
    if (typeof decoded === "string" || typeof decoded.sub !== "string") {
      throw new JsonWebTokenError("Payload d'accès invalide.");
    }
    // Un jeton typé (étape de vérification) n'est jamais un jeton d'accès.
    if (typeof decoded.iat !== "number" || decoded.typ !== undefined) {
      throw new JsonWebTokenError("Payload d'accès invalide.");
    }
    return {
      sub: decoded.sub,
      email: typeof decoded.email === "string" ? decoded.email : "",
      role: typeof decoded.role === "string" ? decoded.role : "",
      iat: decoded.iat,
    };
  }
}

const CHALLENGE_TYPE = "2fa-challenge";
