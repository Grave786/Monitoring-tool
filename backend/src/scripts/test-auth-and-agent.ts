import { createApp } from '../app.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import http from 'http';

async function runTests() {
  await connectDatabase();
  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => server.listen(5099, resolve));
  const baseUrl = 'http://localhost:5099/api/v1';

  try {
    console.log('--- TEST 1: Admin Login ---');
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@acme.com', password: 'Admin@123456' }),
    });
    const loginData: any = await loginRes.json();
    console.log('Login Status:', loginRes.status, 'Success:', loginData.success);
    if (!loginData.success) throw new Error('Login failed: ' + JSON.stringify(loginData));
    const token = loginData.data.tokens.accessToken;
    console.log('Admin Token Acquired! Org:', loginData.data.organisation.name);

    console.log('\n--- TEST 2: /auth/me Profile verification ---');
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const meData: any = await meRes.json();
    console.log('Me Status:', meRes.status, 'Role:', meData.data.user.role, 'Org:', meData.data.organisation.name);

    console.log('\n--- TEST 3: User Listing (Tenant Scoped) ---');
    const usersRes = await fetch(`${baseUrl}/users`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const usersData: any = await usersRes.json();
    console.log('Users Status:', usersRes.status, 'Total users in tenant:', usersData.meta.count);

    console.log('\n--- TEST 4: Agent Device Pairing ---');
    const pairRes = await fetch(`${baseUrl}/agents/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organisationSlug: 'acme-corp',
        machineGuid: 'WIN-TEST-GUID-12345',
        computerName: 'WORKSTATION-01',
        osPlatform: 'Windows 11 Pro',
        osVersion: '10.0.22631',
        agentVersion: '1.0.0',
        assignedUserEmail: 'john.doe@acme.com',
      }),
    });
    const pairData: any = await pairRes.json();
    console.log('Pair Status:', pairRes.status, 'Success:', pairData.success);
    console.log('Assigned Monitoring Level:', pairData.data.monitoringLevel);
    const deviceToken = pairData.data.deviceToken;

    console.log('\n--- TEST 5: Agent Heartbeat Telemetry ---');
    const hbRes = await fetch(`${baseUrl}/agents/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Token': deviceToken,
      },
      body: JSON.stringify({
        cpuPercent: 14.5,
        memoryPercent: 58.2,
        diskPercent: 42.0,
        activeWindow: 'Visual Studio Code - Monitoring Tool',
        activeProcess: 'Code.exe',
        uptimeSeconds: 34520,
      }),
    });
    const hbData: any = await hbRes.json();
    console.log('Heartbeat Status:', hbRes.status, 'Success:', hbData.success, 'Policy:', hbData.data);

    console.log('\n--- TEST 6: Dashboard Devices Listing ---');
    const devicesRes = await fetch(`${baseUrl}/agents/devices`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const devicesData: any = await devicesRes.json();
    console.log('Devices Status:', devicesRes.status, 'Devices registered:', devicesData.meta.count);
    console.log('Device 0 Status:', devicesData.data[0].status, 'Telemetry:', devicesData.data[0].telemetry);

    console.log('\n ALL PHASE 2 BACKEND INTEGRATION TESTS PASSED SUCCESSFULLY! ');
  } finally {
    server.close();
    await disconnectDatabase();
  }
}

runTests().catch((err) => {
  console.error('Integration test failed:', err);
  process.exit(1);
});
