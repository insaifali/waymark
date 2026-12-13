export const MIN_PASSWORD_LENGTH = 12;
export function passwordChecks(value: string) {
  return [
    { label: 'At least 12 characters', met: Array.from(value).length >= MIN_PASSWORD_LENGTH },
    { label: 'One uppercase letter', met: /\p{Lu}/u.test(value) },
    { label: 'One lowercase letter', met: /\p{Ll}/u.test(value) },
    { label: 'One special character', met: /[\p{P}\p{S}]/u.test(value) },
  ];
}
