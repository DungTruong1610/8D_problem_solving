import { useQuery } from '@tanstack/react-query';
import { callFunction, EIGHTD, list } from './api';
import type { Department, Equipment, IntegrationService } from './types';

export const useDepartments = () =>
    useQuery({
        queryKey: ['departments'],
        queryFn: async () => (await list<Department>(`${EIGHTD}/Departments`, { orderby: 'name', top: 200 })).rows,
    });

export const useEquipment = () =>
    useQuery({
        queryKey: ['equipment'],
        queryFn: async () => (await list<Equipment>(`${EIGHTD}/MedicalEquipment`, { orderby: 'equipmentId', top: 1000 })).rows,
    });

export const useIntegrationStatus = () =>
    useQuery({
        queryKey: ['integration'],
        queryFn: () => callFunction<{ services: IntegrationService[] }>('getIntegrationStatus'),
    });
