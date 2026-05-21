const fs = require('fs');
const path = require('path');

function copyDir(src, dest) {
  // Create destination folder if not exists
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (let entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// Clean previous build if it exists
const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
  console.log('Cleaning existing dist/ folder...');
  fs.rmSync(distPath, { recursive: true, force: true });
}

console.log('Copying frontend/ assets to dist/...');
copyDir(path.join(__dirname, 'frontend'), distPath);
console.log('Build completed successfully!');
