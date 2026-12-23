// Validation of the fields used by the auth and admin routes.
import { HttpError } from '../router.ts';
import { text } from '../validate.ts';

const LOGIN = /^[a-z0-9._-]{2,32}$/;

export function loginField(value: unknown): string {
  const login = text(value, 'Login', 1, 32).toLowerCase();
  if (!LOGIN.test(login)) {
    throw new HttpError(400, 'Login może mieć 2-32 znaki: litery bez polskich znaków, cyfry, kropkę, _ i -.');
  }
  return login;
}

// Not trimmed: spaces are part of the password.
export function newPassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 10 || value.length > 128) {
    throw new HttpError(400, 'Hasło musi mieć od 10 do 128 znaków.');
  }
  return value;
}

export function passwordField(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 128) {
    throw new HttpError(400, 'Podaj hasło (najwyżej 128 znaków).');
  }
  return value;
}

export function pinField(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9]{6}$/.test(value)) throw new HttpError(400, 'PIN musi mieć dokładnie 6 cyfr.');
  return value;
}

export const personName = (value: unknown) => text(value, 'Imię', 1, 60);
export const deviceName = (value: unknown) => text(value, 'Nazwa urządzenia', 1, 60);
