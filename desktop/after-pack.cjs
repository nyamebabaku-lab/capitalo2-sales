// Sets the app icon and file details on the .exe without Wine (pure JavaScript, resedit).
const fs = require('fs');
const path = require('path');
exports.default = async (ctx) => {
  if (ctx.electronPlatformName !== 'win32') return;
  const ResEdit = require('resedit');
  const exe = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.exe`);
  const data = fs.readFileSync(exe);
  const res = ResEdit.NtExecutableResource.from(ResEdit.NtExecutable.from(data, { ignoreCert: true }));
  const exeObj = ResEdit.NtExecutable.from(data, { ignoreCert: true });
  const r = ResEdit.NtExecutableResource.from(exeObj);
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(r.entries);
  for (const g of groups) ResEdit.Resource.IconGroupEntry.replaceIconsForResource(r.entries, g.id, g.lang, ico.icons.map((i) => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(r.entries)[0];
  const v = ctx.packager.appInfo.version.split('.').map(Number);
  vi.setFileVersion(v[0], v[1], v[2], 0, 1033); vi.setProductVersion(v[0], v[1], v[2], 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, { CompanyName: 'Capital O2 Natural Health Ltd', FileDescription: 'Capital O2 Daily Sales Returns', ProductName: 'Capital O2 Daily Sales Returns', OriginalFilename: path.basename(exe), LegalCopyright: '© Capital O2 Natural Health Ltd' });
  vi.outputToResourceEntries(r.entries);
  r.outputResource(exeObj);
  fs.writeFileSync(exe, Buffer.from(exeObj.generate()));
  void res;
};
