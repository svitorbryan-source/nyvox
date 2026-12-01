export function required(key:string): string {
  const value=process.env[key]?.trim();
  if(!value) throw new Error(`Configure ${key} no arquivo .env.`);
  return value;
}
