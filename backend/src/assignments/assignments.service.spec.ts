import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AssignmentsService } from './assignments.service';

const futuro = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

describe('AssignmentsService', () => {
  const prisma = {
    teacherActivity: { findFirst: jest.fn(), update: jest.fn() },
    classroom: { findFirst: jest.fn() },
    assignment: { findUnique: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new AssignmentsService(prisma as unknown as PrismaService);
  const dto = { activityId: 'act-1', classroomId: 'salon-1', dueDate: futuro };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    prisma.teacherActivity.findFirst.mockResolvedValue({ id: 'act-1', publishedAt: null });
    prisma.classroom.findFirst.mockResolvedValue({ id: 'salon-1' });
    prisma.assignment.findUnique.mockResolvedValue(null);
    prisma.assignment.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: 'asg-1', createdAt: new Date('2026-12-02T10:00:00Z'), ...data }),
    );
  });

  it('crea la asignación y fija publishedAt en la primera publicación', async () => {
    const asignacion = await service.create('profe-1', dto);

    expect(asignacion.id).toBe('asg-1');
    expect(prisma.assignment.create).toHaveBeenCalledWith({
      data: { activityId: 'act-1', classroomId: 'salon-1', dueDate: new Date(futuro) },
    });
    expect(prisma.teacherActivity.update).toHaveBeenCalledWith({
      where: { id: 'act-1' },
      data: { publishedAt: new Date('2026-12-02T10:00:00Z') },
    });
  });

  it('no cambia publishedAt si la actividad ya estaba publicada', async () => {
    prisma.teacherActivity.findFirst.mockResolvedValue({ id: 'act-1', publishedAt: new Date() });

    await service.create('profe-1', dto);

    expect(prisma.teacherActivity.update).not.toHaveBeenCalled();
  });

  it('rechaza una fecha límite pasada', async () => {
    await expect(
      service.create('profe-1', { ...dto, dueDate: '2020-01-01T00:00:00Z' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.assignment.create).not.toHaveBeenCalled();
  });

  it('filtra la actividad y el salón por profesor (si son de otro, 404)', async () => {
    prisma.teacherActivity.findFirst.mockResolvedValue(null);
    await expect(service.create('profe-2', dto)).rejects.toThrow(NotFoundException);
    expect(prisma.teacherActivity.findFirst).toHaveBeenCalledWith({
      where: { id: 'act-1', teacherId: 'profe-2' },
    });

    prisma.teacherActivity.findFirst.mockResolvedValue({ id: 'act-1', publishedAt: null });
    prisma.classroom.findFirst.mockResolvedValue(null);
    await expect(service.create('profe-2', dto)).rejects.toThrow(NotFoundException);
    expect(prisma.classroom.findFirst).toHaveBeenCalledWith({
      where: { id: 'salon-1', teacherId: 'profe-2' },
    });
  });

  it('responde 409 si la actividad ya se publicó en ese salón', async () => {
    prisma.assignment.findUnique.mockResolvedValue({ id: 'asg-0' });

    await expect(service.create('profe-1', dto)).rejects.toThrow(ConflictException);
  });
});
