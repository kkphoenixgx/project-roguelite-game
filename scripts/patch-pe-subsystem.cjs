/**
 * patch-pe-subsystem.cjs
 * 
 * Utilitário para modificar o subsistema de executáveis Windows PE (.exe)
 * de Console (IMAGE_SUBSYSTEM_WINDOWS_CUI = 3) para Windows GUI (IMAGE_SUBSYSTEM_WINDOWS_GUI = 2).
 * 
 * Isso suprime a abertura de janelas pretas de terminal/cmd ao iniciar sidecars no Windows (como Ollama e Panteão Engine).
 */

const fs = require('fs');
const path = require('path');

const IMAGE_SUBSYSTEM_WINDOWS_GUI = 2;
const IMAGE_SUBSYSTEM_WINDOWS_CUI = 3;

function patchPeSubsystem(filePath, targetSubsystem = IMAGE_SUBSYSTEM_WINDOWS_GUI) {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    console.warn(`[patch-pe-subsystem] Arquivo não encontrado: ${resolvedPath}`);
    return false;
  }

  const buf = fs.readFileSync(resolvedPath);
  if (buf.length < 64) {
    console.warn(`[patch-pe-subsystem] Arquivo muito pequeno para ser um PE válido: ${resolvedPath}`);
    return false;
  }

  // Verifica assinatura DOS ("MZ")
  if (buf[0] !== 0x4D || buf[1] !== 0x5A) {
    console.warn(`[patch-pe-subsystem] Não é um executável DOS/PE válido (falta MZ): ${resolvedPath}`);
    return false;
  }

  const peOffset = buf.readUInt32LE(0x3C);
  if (peOffset + 94 > buf.length) {
    console.warn(`[patch-pe-subsystem] Offset PE inválido ou corrompido: ${peOffset} em ${resolvedPath}`);
    return false;
  }

  // Verifica assinatura PE ("PE\0\0")
  if (buf[peOffset] !== 0x50 || buf[peOffset + 1] !== 0x45 || buf[peOffset + 2] !== 0x00 || buf[peOffset + 3] !== 0x00) {
    console.warn(`[patch-pe-subsystem] Assinatura PE não encontrada em 0x${peOffset.toString(16)}: ${resolvedPath}`);
    return false;
  }

  const optionalHeaderOffset = peOffset + 24;
  const magic = buf.readUInt16LE(optionalHeaderOffset);

  // PE32 (0x10B) ou PE32+ (0x20B)
  if (magic !== 0x10B && magic !== 0x20B) {
    console.warn(`[patch-pe-subsystem] Magic do Optional Header desconhecido (0x${magic.toString(16)}): ${resolvedPath}`);
    return false;
  }

  // Subsystem fica no offset 68 dentro do Optional Header para PE32 e PE32+
  const subsystemOffset = optionalHeaderOffset + 68;
  const currentSubsystem = buf.readUInt16LE(subsystemOffset);

  if (currentSubsystem === targetSubsystem) {
    console.log(`[patch-pe-subsystem] ${path.basename(resolvedPath)} já possui subsystem = ${targetSubsystem}. Nenhuma alteração necessária.`);
    return true;
  }

  buf.writeUInt16LE(targetSubsystem, subsystemOffset);
  fs.writeFileSync(resolvedPath, buf);

  console.log(`[patch-pe-subsystem] SUCESSO: ${path.basename(resolvedPath)} alterado de Subsystem ${currentSubsystem} -> ${targetSubsystem} (${targetSubsystem === 2 ? 'GUI / No Console' : 'Console'})`);
  return true;
}

module.exports = { patchPeSubsystem, IMAGE_SUBSYSTEM_WINDOWS_GUI, IMAGE_SUBSYSTEM_WINDOWS_CUI };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.log("Uso: node patch-pe-subsystem.cjs <caminho-para-exe> [caminho2...]");
    process.exit(1);
  }

  let allSuccess = true;
  for (const file of args) {
    const success = patchPeSubsystem(file);
    if (!success) allSuccess = false;
  }

  process.exit(allSuccess ? 0 : 1);
}
