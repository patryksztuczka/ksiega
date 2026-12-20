export const accountNameOf = (user: { readonly name: string; readonly email: string }) =>
  user.name.trim() === "" ? user.email : user.name;

export const initialsOf = (accountName: string): string => {
  const letters = accountName
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return letters === "" ? "?" : letters;
};
