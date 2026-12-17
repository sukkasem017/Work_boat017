# Student Space — UI/UX Prototype

เว็บไซต์ต้นแบบระบบประวัติส่วนตัวและจัดเก็บเอกสารนักศึกษา มี 3 หน้าจอหลัก: Login, Profile และ Files

## วิธีเปิดใช้งาน
1. แตกไฟล์ ZIP
2. เปิดโฟลเดอร์ด้วย Visual Studio Code
3. เปิด index.html ด้วย Live Server หรือเว็บเบราว์เซอร์

## การเชื่อมต่อ Supabase
- ตั้งค่า URL และ publishable key ใน config.js (ห้ามใส่ service_role/secret key)
- เปิดผ่าน Live Server หรือ web server (ไม่ใช่ดับเบิลคลิกไฟล์) เพื่อให้ session ทำงานถูกต้อง
- ผู้ใช้ล็อกอินด้วย "รหัสนักศึกษา + รหัสผ่าน" ระบบแปลงเป็นอีเมลภายใน (รหัส@student.studentspace.app)
- Admin เพิ่ม/ลบนักศึกษาผ่าน Edge Function admin-students ซึ่งตรวจ role ฝั่ง server ทุกครั้ง
- สิทธิ์ทั้งหมดควบคุมด้วย RLS และ Storage Policies ใน supabase_schema.sql

ดูคู่มือ คู่มือเชื่อมต่อ_Supabase.docx และ SQL supabase_schema.sql
