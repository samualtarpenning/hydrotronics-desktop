const fs = require("fs");
const path = require("path");

const extraFiles = [];
for (const name of [".env", ".env.local"]) {
  const from = path.join(process.cwd(), name);
  if (fs.existsSync(from)) {
    extraFiles.push({ from: name, to: name });
  }
}

module.exports = {
  appId: "com.hydrotronics.desktop",
  productName: "Hydrotronics Desktop",
  directories: {
    output: "release",
  },
  files: ["dist/**/*", "dist-electron/**/*", "package.json"],
  extraFiles,
  win: {
    target: ["nsis", "portable"],
  },
  publish: [
    {
      provider: "github",
      owner: "samualtarpenning",
      repo: "hydrotronics-desktop",
    },
  ],
};
