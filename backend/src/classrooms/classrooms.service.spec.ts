import { ConflictException, NotFoundException } from '@nestjs/common';
import { ClassroomType, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ClassroomsService, CODE_CHARSET, CODE_LENGTH } from './classrooms.service';

describe('ClassroomsService', () => {
  const prisma = {
    classroom: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn() },
    classroomMember: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn() },
    assignment: { findMany: jest.fn() },
    progress: { findMany: jest.fn() },
  };
  const service = new ClassroomsService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.classroom.create.mockImplementation(({ data }) => Promise.resolve(data));
  });

  it.each(['GRUPO', 'INDIVIDUAL'] as ClassroomType[])(
    'genera un código de la longitud correcta y sin caracteres ambiguos (%s)',
    async (type) => {
      prisma.classroom.findUnique.mockResolvedValue(null);

      const { joinCode } = await service.create('profe-1', { name: 'Salón', type });

      expect(joinCode).toHaveLength(CODE_LENGTH[type]);
      expect([...joinCode].every((c) => CODE_CHARSET.includes(c))).toBe(true);
    },
  );

  it('reintenta si el código generado ya existe', async () => {
    prisma.classroom.findUnique.mockResolvedValueOnce({ id: 'ocupado' }).mockResolvedValue(null);

    await service.create('profe-1', { name: 'Salón', type: 'GRUPO' });

    expect(prisma.classroom.findUnique).toHaveBeenCalledTimes(2);
  });

  it('acepta el código en minúsculas al unirse', async () => {
    prisma.classroom.findUnique.mockResolvedValue({ id: 'salon-1' });
    prisma.classroomMember.findUnique.mockResolvedValue(null);

    await service.join('alumno-1', { joinCode: 'abc234' });

    expect(prisma.classroom.findUnique).toHaveBeenCalledWith({ where: { joinCode: 'ABC234' } });
    expect(prisma.classroomMember.create).toHaveBeenCalled();
  });

  it('rechaza un código inexistente con 404', async () => {
    prisma.classroom.findUnique.mockResolvedValue(null);

    await expect(service.join('alumno-1', { joinCode: 'XXXXXX' })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rechaza unirse dos veces al mismo salón con 409', async () => {
    prisma.classroom.findUnique.mockResolvedValue({ id: 'salon-1' });
    prisma.classroomMember.findUnique.mockResolvedValue({ classroomId: 'salon-1' });

    await expect(service.join('alumno-1', { joinCode: 'ABC234' })).rejects.toThrow(
      ConflictException,
    );
  });

  it('lista al profesor los salones que creó', async () => {
    prisma.classroom.findMany.mockResolvedValue([{ id: 'salon-1' }]);

    const r = await service.listMine('profe-1', Role.PROFESOR);

    expect(prisma.classroom.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { teacherId: 'profe-1' } }),
    );
    expect(r).toEqual([{ id: 'salon-1' }]);
  });

  it('lista al estudiante los salones a los que se unió', async () => {
    prisma.classroomMember.findMany.mockResolvedValue([
      { classroom: { id: 'salon-1' } },
      { classroom: { id: 'tutoria-1' } },
    ]);

    const r = await service.listMine('alumno-1', Role.ESTUDIANTE);

    expect(prisma.classroomMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { studentId: 'alumno-1' } }),
    );
    expect(r).toEqual([{ id: 'salon-1' }, { id: 'tutoria-1' }]);
  });

  it('muestra los miembros solo al profesor dueño del salón', async () => {
    prisma.classroom.findFirst.mockResolvedValue({ id: 'salon-1' });
    prisma.classroomMember.findMany.mockResolvedValue([]);

    await service.listMembers('profe-1', 'salon-1');

    expect(prisma.classroom.findFirst).toHaveBeenCalledWith({
      where: { id: 'salon-1', teacherId: 'profe-1' },
    });
  });

  it('responde 404 a un profesor que no es dueño del salón', async () => {
    prisma.classroom.findFirst.mockResolvedValue(null);

    await expect(service.listMembers('otro-profe', 'salon-1')).rejects.toThrow(NotFoundException);
    expect(prisma.classroomMember.findMany).not.toHaveBeenCalled();
  });

  describe('getProgress', () => {
    const ayer = new Date(Date.now() - 24 * 3600 * 1000);
    const manana = new Date(Date.now() + 24 * 3600 * 1000);

    beforeEach(() => {
      prisma.classroom.findFirst.mockResolvedValue({ id: 'salon-1' });
      prisma.classroomMember.findMany.mockResolvedValue([
        { studentId: 'e1', student: { id: 'e1', email: 'e1@x.com' } },
        { studentId: 'e2', student: { id: 'e2', email: 'e2@x.com' } },
      ]);
      prisma.assignment.findMany.mockResolvedValue([
        { id: 'a1', activityId: 'act-1', dueDate: ayer, activity: { title: 'Sumas' } },
        { id: 'a2', activityId: 'act-2', dueDate: manana, activity: { title: 'Restas' } },
      ]);
    });

    it('calcula completado, atrasado y pendiente, usando el último intento', async () => {
      const entregado = new Date();
      prisma.progress.findMany.mockResolvedValue([
        // ordenados del más reciente al más antiguo
        { studentId: 'e1', activityId: 'act-1', score: 3, totalPreguntas: 3, submittedAt: entregado },
        { studentId: 'e1', activityId: 'act-1', score: 1, totalPreguntas: 3, submittedAt: ayer },
      ]);

      const r = await service.getProgress('profe-1', 'salon-1');

      expect(r.students[0].assignments).toEqual([
        { assignmentId: 'a1', estado: 'completado', score: 3, total: 3, submittedAt: entregado },
        { assignmentId: 'a2', estado: 'pendiente', score: null, total: null, submittedAt: null },
      ]);
      expect(r.students[1].assignments.map((a) => a.estado)).toEqual(['atrasado', 'pendiente']);
      expect(r.assignments.map((a) => a.title)).toEqual(['Sumas', 'Restas']);
    });

    it('un salón sin asignaciones no consulta progreso', async () => {
      prisma.assignment.findMany.mockResolvedValue([]);

      const r = await service.getProgress('profe-1', 'salon-1');

      expect(prisma.progress.findMany).not.toHaveBeenCalled();
      expect(r.students.every((s) => s.assignments.length === 0)).toBe(true);
    });

    it('filtra por profesor: si el salón es de otro, 404', async () => {
      prisma.classroom.findFirst.mockResolvedValue(null);

      await expect(service.getProgress('profe-2', 'salon-1')).rejects.toThrow(NotFoundException);
      expect(prisma.classroom.findFirst).toHaveBeenCalledWith({
        where: { id: 'salon-1', teacherId: 'profe-2' },
      });
    });
  });
});
