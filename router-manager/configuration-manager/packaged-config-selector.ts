/**
 * @file packaged-config-selector.ts
 * @description Handles packaged-app configuration file selection and persistence.
 * @author Quest-Global
 */

import fs from 'fs';
import { execFileSync } from 'child_process';
import CONSTANT from '../utilities/constant';

const { CONFIG_SELECTION_TIMEOUT_SECONDS } = CONSTANT.CONFIGURATION;

function copySelectedConfigFile(selectedConfigFile: string, configFile: string): void {
    if (!selectedConfigFile) {
        displayErrorMessageAndExit(`No configuration file was selected.`);
    }

    const fileContents = readConfigFileContents(selectedConfigFile);
    fs.writeFileSync(configFile, fileContents, 'utf-8');
    console.info(`Configuration file copied to ${configFile}`);
}

function readConfigFileContents(selectedConfigFile: string): string {
    if (!fs.existsSync(selectedConfigFile)) {
        displayErrorMessageAndExit(`Selected configuration file does not exist: ${selectedConfigFile}`);
    }

    const fileContents = fs.readFileSync(selectedConfigFile, 'utf-8');
    JSON.parse(fileContents);
    return fileContents;
}

function openWindowsConfigSelector(): string | undefined {
    const script = [
        'Add-Type -AssemblyName System.Windows.Forms',
        '$dialog = New-Object System.Windows.Forms.OpenFileDialog',
        '$dialog.Title = "Select DICOM Router configuration file"',
        '$dialog.Filter = "JSON configuration (*.json)|*.json|All files (*.*)|*.*"',
        '$dialog.Multiselect = $false',
        'if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dialog.FileName }',
    ].join('; ');

    return execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { encoding: 'utf-8' }).trim();
}

function openMacConfigSelector(): string {
    const selectedFile = execFileSync('osascript', ['-e', 'POSIX path of (choose file with prompt "Select DICOM Router configuration file")'], { encoding: 'utf-8' }).trim();

    if (!selectedFile.endsWith('.json')) {
        displayErrorMessageAndExit('Invalid file type selected. Please select a JSON configuration file.');
    }

    return selectedFile;
}

function isMacDialogCancel(error: unknown): boolean {
    return process.platform === CONSTANT.PACKAGE.PLATFORM.MAC && error instanceof Error && error.message.includes('User cancelled');
}

export function readLineFromConsole(): string {
    const input: string[] = [];
    const buffer = Buffer.alloc(1);
    const inputFd = process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS ? process.stdin.fd : fs.openSync('/dev/tty', 'r');

    try {
        while (fs.readSync(inputFd, buffer, 0, 1, null) > 0) {
            const character = buffer.toString('utf-8');
            if (character === '\n') {
                break;
            }

            if (character !== '\r') {
                input.push(character);
            }
        }
    } finally {
        if (inputFd !== process.stdin.fd) {
            fs.closeSync(inputFd);
        }
    }

    return input.join('').trim();
}

function displayErrorMessageAndExit(message: string): never {
    console.info(message);
    console.info('');
    console.info('Press Enter to exit the application...');

    readLineFromConsole();
    process.exit(1);
}

export function promptForConfigSelection(): boolean {
    // No controlling terminal (launchd, systemd, a Windows service, a piped shell):
    // there is nobody to press a key, and the POSIX branch would fail reading
    // /dev/tty once per second for the whole countdown. Skip straight to "keep the
    // existing configuration" rather than burning the timeout on an impossible prompt.
    if (!process.stdin.isTTY) {
        console.info('No terminal attached — starting with the existing configuration file.');
        return false;
    }

    if (process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
        const script = [
            `$seconds = ${CONFIG_SELECTION_TIMEOUT_SECONDS}`,
            'Write-Host "DICOM Router will start with the existing configuration file."',
            `Write-Host "Press C within ${CONFIG_SELECTION_TIMEOUT_SECONDS} seconds to review or change configuration."`,
            'while ($seconds -gt 0) {',
            '  Write-Host -NoNewline ("`rStarting in {0} seconds... " -f $seconds)',
            '  $end = (Get-Date).AddSeconds(1)',
            '  while ((Get-Date) -lt $end) {',
            '    if ([Console]::KeyAvailable) {',
            '      $key = [Console]::ReadKey($true)',
            '      if ($key.KeyChar -eq "c" -or $key.KeyChar -eq "C") { Write-Host ""; exit 0 }',
            '    }',
            '    Start-Sleep -Milliseconds 100',
            '  }',
            '  $seconds--',
            '}',
            'Write-Host ""',
            'Write-Host "No new configuration file selected. Using existing configuration file."',
            'exit 1',
        ].join('; ');

        try {
            execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { stdio: 'inherit' });
            return true;
        } catch {
            return false;
        }
    }

    const command = [
        `seconds=${CONFIG_SELECTION_TIMEOUT_SECONDS}`,
        'printf "DICOM Router will start with the existing configuration file.\\n"',
        `printf "Press C then Enter within ${CONFIG_SELECTION_TIMEOUT_SECONDS} seconds to review or change configuration.\\n"`,
        'while [ "$seconds" -gt 0 ]; do',
        '  printf "\\rStarting in %s seconds... " "$seconds"',
        '  if read -r -t 1 answer < /dev/tty 2>/dev/null; then',
        '    case "$answer" in [cC]*) printf "\\n"; exit 0;; esac',
        '  fi',
        '  seconds=$((seconds - 1))',
        'done',
        'printf "\\n"',
        'printf "No new configuration file selected. Using existing configuration file.\\n"',
        'exit 1',
    ].join('\n');

    try {
        execFileSync('sh', ['-c', command], { stdio: 'inherit' });
        return true;
    } catch {
        return false;
    }
}

// eslint-disable-next-line consistent-return
function selectConfigFile(): string | undefined {
    try {
        if (process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
            return openWindowsConfigSelector();
        }

        if (process.platform === CONSTANT.PACKAGE.PLATFORM.MAC) {
            return openMacConfigSelector();
        }

        displayErrorMessageAndExit(`Configuration file selector is not available.`);
    } catch (err) {
        if (isMacDialogCancel(err)) {
            displayErrorMessageAndExit('Configuration file selection was cancelled.');
        }

        displayErrorMessageAndExit(`Native configuration file selector failed. ${err}`);
    }
}

export function selectAndSavePackagedConfigFile(configFile: string, isFirstLaunch: boolean): void {
    if (isFirstLaunch) {
        console.info('No DICOM Router configuration file found. Please select a configuration file.');
    }

    try {
        const selectedConfigFile = selectConfigFile();
        copySelectedConfigFile(selectedConfigFile || '', configFile);
    } catch (err) {
        if (isFirstLaunch) {
            displayErrorMessageAndExit(`Configuration file is required to start the DICOM Router. ${err}`);
        }

        console.warn(`Could not update configuration file. Using existing configuration file. ${err}`);
    }
}
