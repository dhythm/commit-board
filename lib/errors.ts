export class InvalidInput extends Error {}
export class LoginRequired extends Error {
  constructor() {
    super('ログインが必要です。');
  }
}
