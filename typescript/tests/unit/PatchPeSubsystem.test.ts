import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

// @ts-ignore
const { patchPeSubsystem, IMAGE_SUBSYSTEM_WINDOWS_GUI, IMAGE_SUBSYSTEM_WINDOWS_CUI } = require('../../../scripts/patch-pe-subsystem.cjs');

describe('patchPeSubsystem Unit Test', () => {
  const tempTestExe = path.join(__dirname, 'mock_binary.exe');

  beforeEach(() => {
    // Cria um buffer simulando um executável PE32+ (64-bit) válido
    // Tamanho: 512 bytes
    const buf = Buffer.alloc(512);

    // DOS Header: "MZ" no início
    buf[0] = 0x4D;
    buf[1] = 0x5A;

    // e_lfanew no offset 0x3C aponta para 0x80
    buf.writeUInt32LE(0x80, 0x3C);

    // PE Signature no offset 0x80: "PE\0\0"
    buf[0x80] = 0x50;
    buf[0x81] = 0x45;
    buf[0x82] = 0x00;
    buf[0x83] = 0x00;

    // Optional Header começa em 0x80 + 24 = 0x98
    // Magic PE32+ (0x20B) em 0x98
    buf.writeUInt16LE(0x20B, 0x98);

    // Subsystem fica no offset 0x98 + 68 = 0xDC
    // Configura como Console (3)
    buf.writeUInt16LE(IMAGE_SUBSYSTEM_WINDOWS_CUI, 0xDC);

    fs.writeFileSync(tempTestExe, buf);
  });

  afterEach(() => {
    if (fs.existsSync(tempTestExe)) {
      fs.unlinkSync(tempTestExe);
    }
  });

  it('deve identificar e alterar o subsistema de Console (3) para GUI (2)', () => {
    const success = patchPeSubsystem(tempTestExe, IMAGE_SUBSYSTEM_WINDOWS_GUI);
    expect(success).toBe(true);

    const patchedBuf = fs.readFileSync(tempTestExe);
    const subsystem = patchedBuf.readUInt16LE(0xDC);
    expect(subsystem).toBe(IMAGE_SUBSYSTEM_WINDOWS_GUI);
  });

  it('deve ser idempotente quando executado repetidas vezes', () => {
    patchPeSubsystem(tempTestExe, IMAGE_SUBSYSTEM_WINDOWS_GUI);
    const secondRun = patchPeSubsystem(tempTestExe, IMAGE_SUBSYSTEM_WINDOWS_GUI);
    expect(secondRun).toBe(true);

    const patchedBuf = fs.readFileSync(tempTestExe);
    expect(patchedBuf.readUInt16LE(0xDC)).toBe(IMAGE_SUBSYSTEM_WINDOWS_GUI);
  });

  it('deve retornar false com segurança para arquivos inexistentes ou corrompidos', () => {
    expect(patchPeSubsystem('/caminho/inexistente.exe')).toBe(false);

    const corruptPath = path.join(__dirname, 'corrupt.exe');
    fs.writeFileSync(corruptPath, Buffer.from('arquivo corrompido sem cabecalho pe'));
    try {
      expect(patchPeSubsystem(corruptPath)).toBe(false);
    } finally {
      if (fs.existsSync(corruptPath)) fs.unlinkSync(corruptPath);
    }
  });
});
