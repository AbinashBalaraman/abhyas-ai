// sanity test for MarkdownRenderer normalize step 3
let clean = 'Inline \\(x^2 + y^2\\) and display \\[ a^2 + b^2 = c^2 \\]';
clean = clean.replace(/\\\[\s*([\s\S]*?)\s*\\\]/g, (_m, g) => `$$\n${g}\n$$`);
clean = clean.replace(/\\\(\s*([\s\S]*?)\s*\\\)/g, (_m, g) => `$${g}$`);
console.log(clean);
const ok = clean.includes('$x^2 + y^2$') && clean.includes('$$\na^2 + b^2 = c^2\n$$');
console.log(ok ? 'NORMALIZE OK' : 'NORMALIZE FAIL');
process.exit(ok ? 0 : 1);
